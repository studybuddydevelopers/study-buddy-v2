import { SPEECH_SAMPLE_RATE } from "@/lib/ai/speech/pcm";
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
  onPlaying: () => void,
  cache: (audio: Blob) => string,
  reuseOpening = false,
) {
  // Resume within the original click so browsers can play audio as it arrives.
  const context = openAudioContext();
  if (context) void context.resume().catch(() => {});
  let started = false;
  let playAfterDownload = false;
  let nextStart = 0;
  let lastEnded = Promise.resolve();
  let endPlayback = () => {};

  function close() {
    endPlayback();
    if (context && context.state !== "closed") void context.close().catch(() => {});
  }

  function schedule(pcm: Uint8Array) {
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
      onPlaying();
    }
  }

  signal.addEventListener("abort", close, { once: true });
  try {
    const clip = await fetchSpeechAudio(endpoint, voice, signal, context ? schedule : undefined, reuseOpening);
    signal.throwIfAborted();
    const url = cache(clip);
    if (!started) return url;
    await lastEnded;
    return null;
  } finally {
    signal.removeEventListener("abort", close);
    close();
  }
}
