import type { SpeechVoice } from "@/lib/ai/speech/voices";
import {
  SPEECH_FRAME_LIMIT,
  SPEECH_MAX_AUDIO_BYTES,
  SPEECH_STREAM_DONE,
  SPEECH_STREAM_FAILED,
  SPEECH_STREAM_IDLE,
  SPEECH_STREAM_TYPE,
  SPEECH_WAV_HEADER_SIZE,
  speechWavHeader,
} from "@/lib/ai/speech/pcm";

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
      ...(playChunk ? { Accept: SPEECH_STREAM_TYPE } : {}),
    },
    body: JSON.stringify({ voice, ...(reuseOpening ? { reuseOpening: true } : {}) }),
    signal,
  });
  while (response.status === 202) {
    if (Date.now() >= deadline) throw new Error("Audio is taking too long. Please try again.");
    const retryAfter = Number(response.headers.get("Retry-After")) || 5;
    const waitMs = Math.max(1, Math.min(15, retryAfter)) * 1000;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        signal.removeEventListener("abort", abort);
        resolve();
      }, waitMs);
      function abort() {
        clearTimeout(timer);
        signal.removeEventListener("abort", abort);
        reject(signal.reason);
      }
      signal.addEventListener("abort", abort, { once: true });
      if (signal.aborted) abort();
    });
    response = await fetch(statusUrl, { signal, cache: "no-store" });
  }
  const contentType = response.headers.get("content-type");
  if (response.ok && contentType === SPEECH_STREAM_TYPE && response.body && playChunk) {
    return readSpeechStream(response.body, playChunk);
  }
  if (!response.ok || contentType !== "audio/wav") {
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : "Could not read this response aloud. Please try again.");
  }
  return response.blob();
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
