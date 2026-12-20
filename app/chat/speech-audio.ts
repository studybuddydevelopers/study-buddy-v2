import type { SpeechVoice } from "@/lib/ai/speech/voices";
import {
  SPEECH_EVENT_STREAM_TYPE,
  SPEECH_FRAME_LIMIT,
  SPEECH_MAX_AUDIO_BYTES,
  SPEECH_PREPARED_MAX_BYTES,
  SPEECH_STREAM_DONE,
  SPEECH_STREAM_FAILED,
  SPEECH_STREAM_IDLE,
  SPEECH_STREAM_TYPE,
  SPEECH_WAV_HEADER_SIZE,
  speechWavHeader,
  speechWavPcm,
} from "@/lib/ai/speech/pcm";

function waitForSpeech(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", abort);
      resolve();
    }, ms);
    function abort() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
  });
}

export async function fetchPreparedSpeechOpening(endpoint: string, voice: SpeechVoice, signal: AbortSignal) {
  const prepared = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voice, prepareOpening: true }),
    signal,
  });
  if (prepared.status !== 204) return undefined;

  for (let attempt = 0; attempt < 3; attempt++) {
    await waitForSpeech(attempt === 0 ? 500 : 2_000, signal);
    const response = await fetch(`${endpoint}?voice=${voice}&opening=true`, { signal, cache: "no-store" });
    if (response.status === 202) continue;
    if (!response.ok || response.headers.get("content-type") !== "audio/wav") return undefined;
    const wav = new Uint8Array(await response.arrayBuffer());
    return wav.length <= SPEECH_PREPARED_MAX_BYTES ? speechWavPcm(wav) : undefined;
  }
}

export async function fetchSpeechAudio(
  endpoint: string,
  voice: SpeechVoice,
  signal: AbortSignal,
  playChunk?: (pcm: Uint8Array) => void,
  reuseOpening = false,
) {
  const statusUrl = `${endpoint}?voice=${voice}`;
  const deadline = Date.now() + 10 * 60_000;
  let response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(playChunk ? { Accept: SPEECH_EVENT_STREAM_TYPE } : {}),
    },
    body: JSON.stringify({ voice, ...(reuseOpening ? { reuseOpening: true } : {}) }),
    signal,
  });
  while (response.status === 202) {
    if (Date.now() >= deadline) throw new Error("Audio is taking too long. Please try again.");
    const retryAfter = Number(response.headers.get("Retry-After")) || 5;
    await waitForSpeech(Math.max(1, Math.min(15, retryAfter)) * 1000, signal);
    response = await fetch(statusUrl, { signal, cache: "no-store" });
  }
  const contentType = response.headers.get("content-type")?.split(";", 1)[0];
  if (response.ok && response.body && playChunk) {
    if (contentType === SPEECH_EVENT_STREAM_TYPE) {
      return readSpeechStream(decodeSpeechEvents(response.body), playChunk);
    }
    if (contentType === SPEECH_STREAM_TYPE) return readSpeechStream(response.body, playChunk);
  }
  if (!response.ok || contentType !== "audio/wav") {
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : "Could not read this response aloud. Please try again.");
  }
  return response.blob();
}

function decodeSpeechEvents(stream: ReadableStream<Uint8Array>) {
  const dataPrefix = "data: ";
  const maxEventLength = dataPrefix.length + 4 * Math.ceil((SPEECH_FRAME_LIMIT + 4) / 3);
  let pending = "";
  return stream.pipeThrough(new TextDecoderStream()).pipeThrough(new TransformStream<string, Uint8Array>({
    transform(text, controller) {
      pending += text;
      let boundary = pending.indexOf("\n\n");
      while (boundary !== -1) {
        const event = pending.slice(0, boundary);
        pending = pending.slice(boundary + 2);
        if (!event.startsWith(dataPrefix) || event.length > maxEventLength) {
          throw new Error("Could not read this response aloud.");
        }
        const bytes = atob(event.slice(dataPrefix.length));
        controller.enqueue(Uint8Array.from(bytes, (byte) => byte.charCodeAt(0)));
        boundary = pending.indexOf("\n\n");
      }
      if (pending.length > maxEventLength + 1) throw new Error("Could not read this response aloud.");
    },
  }));
}

export async function readSpeechStream(
  stream: ReadableStream<Uint8Array>,
  playChunk: (pcm: Uint8Array) => void,
) {
  const reader = stream.getReader();
  const fragments: BlobPart[] = [];
  let pcmBytes = 0;
  let pending = new Uint8Array(0);
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) throw new Error("Audio playback was interrupted. Please try again.");
      const bytes = new Uint8Array(pending.length + value.length);
      bytes.set(pending);
      bytes.set(value, pending.length);
      const view = new DataView(bytes.buffer);
      let offset = 0;
      while (bytes.length - offset >= 4) {
        const size = view.getUint32(offset);
        if (size === SPEECH_STREAM_DONE && pcmBytes > 0) {
          return new Blob([speechWavHeader(pcmBytes), ...fragments], { type: "audio/wav" });
        }
        if (size === SPEECH_STREAM_FAILED) throw new Error("Speech is unavailable right now. Please try again.");
        if (size === SPEECH_STREAM_IDLE) {
          offset += 4;
          continue;
        }
        if (size > SPEECH_FRAME_LIMIT || size % 2 || pcmBytes + size + SPEECH_WAV_HEADER_SIZE > SPEECH_MAX_AUDIO_BYTES) {
          throw new Error("Could not read this response aloud. Please try again.");
        }
        if (bytes.length - offset < 4 + size) break;
        const pcm = bytes.slice(offset + 4, offset + 4 + size);
        fragments.push(pcm);
        pcmBytes += size;
        playChunk(pcm);
        offset += 4 + size;
      }
      pending = bytes.slice(offset);
    }
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}
