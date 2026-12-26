import { SPEECH_SAMPLE_RATE, speechWavPcm } from "@/lib/ai/speech/pcm";
import type { SpeechVoice } from "@/lib/ai/speech/voices";
import { fetchSpeechAudio } from "./speech-audio";

function openAudioContext() {
  try {
    return typeof AudioContext === "undefined" ? null : new AudioContext();
  } catch {
    return null;
  }
}

export async function playSpeechFromServer(
  endpoint: string,
  voice: SpeechVoice,
  signal: AbortSignal,
  onPlaying: (path: "prefetched" | "streamed", delayMs: number) => void,
  cache: (audio: Blob) => string,
  reuseOpening = false,
  opening?: Uint8Array,
) {
  // Resume within the original click so browsers can play audio as it arrives.
  const context = openAudioContext();
  const resumed = context?.resume().catch(() => {});
  let playedOpening: Uint8Array | undefined;
  let skippedOpeningBytes = 0;
  let streamedAudio = false;
  let started = false;
  let playAfterDownload = false;
  let nextStart = 0;
  let lastEnded = Promise.resolve();
  let endPlayback = () => {};

  function close() {
    endPlayback();
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }

  function schedule(pcm: Uint8Array, prepared = false) {
    if (!context || signal.aborted || playAfterDownload) return;
    if (!started && context.state !== "running") {
      playAfterDownload = true;
      return;
    }
    const buffer = context.createBuffer(1, pcm.byteLength / 2, SPEECH_SAMPLE_RATE);
    const channel = buffer.getChannelData(0);
    const view = new DataView(pcm.buffer, pcm.byteOffset, pcm.byteLength);
    for (let index = 0; index < channel.length; index++) {
      channel[index] = view.getInt16(index * 2, true) / 32768;
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    lastEnded = new Promise<void>((resolve) => {
      endPlayback = resolve;
      source.onended = () => {
        source.disconnect();
        resolve();
      };
    });
    const start = Math.max(nextStart, context.currentTime + 0.02);
    source.start(start);
    nextStart = start + buffer.duration;
    if (!started) {
      started = true;
      // Estimate first output, including the scheduled lead and available device timing.
      const delay = Math.max(0, start - context.currentTime) +
        (context.baseLatency || 0) + (context.outputLatency || 0);
      onPlaying(prepared ? "prefetched" : "streamed", delay * 1000);
    }
  }

  function scheduleContinuation(chunk: Uint8Array) {
    streamedAudio = true;
    const available = playedOpening ? playedOpening.length - skippedOpeningBytes : 0;
    const skip = Math.min(chunk.length, available);
    for (let index = 0; index < skip; index++) {
      if (chunk[index] !== playedOpening?.[skippedOpeningBytes + index]) {
        throw new Error("The prepared audio changed. Tap Read aloud again to restart it.");
      }
    }
    skippedOpeningBytes += skip;
    if (skip < chunk.length) schedule(chunk.subarray(skip));
  }

  signal.addEventListener("abort", close, { once: true });
  try {
    if (context && opening) {
      if (context.state !== "running") {
        await Promise.race([resumed, new Promise<void>((resolve) => setTimeout(resolve, 60))]);
      }
      signal.throwIfAborted();
      if (context.state === "running") {
        schedule(opening, true);
        if (started) playedOpening = opening;
      }
    }
    const clip = await fetchSpeechAudio(endpoint, voice, signal, context ? scheduleContinuation : undefined, reuseOpening);
    signal.throwIfAborted();
    if (playedOpening && !streamedAudio) {
      const pcm = speechWavPcm(new Uint8Array(await clip.arrayBuffer()));
      if (!pcm) throw new Error("Could not read this response aloud.");
      scheduleContinuation(pcm);
    }
    if (playedOpening && skippedOpeningBytes !== playedOpening.length) {
      throw new Error("Audio playback was interrupted. Please try again.");
    }
    const url = cache(clip);
    if (!started) return url;
    await lastEnded;
    return null;
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}
