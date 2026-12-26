export const SPEECH_SAMPLE_RATE = 24_000;
export const SPEECH_WAV_HEADER_SIZE = 44;
export const SPEECH_MAX_AUDIO_BYTES = 32 * 1024 * 1024;
export const SPEECH_PREPARED_MAX_BYTES = 256 * 1024;
export const SPEECH_EVENT_STREAM_TYPE = "text/event-stream";
export const SPEECH_STREAM_TYPE = "application/vnd.studybuddy.speech-pcm";
export const SPEECH_FRAME_LIMIT = 64 * 1024;
export const SPEECH_STREAM_IDLE = 0;
export const SPEECH_STREAM_FAILED = 0xffff_fffe;
export const SPEECH_STREAM_DONE = 0xffff_ffff;

export function speechWavHeader(pcmBytes: number) {
  const header = new Uint8Array(SPEECH_WAV_HEADER_SIZE);
  const view = new DataView(header.buffer);
  header.set([82, 73, 70, 70], 0); // RIFF
  view.setUint32(4, pcmBytes + 36, true);
  header.set([87, 65, 86, 69, 102, 109, 116, 32], 8); // WAVEfmt
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SPEECH_SAMPLE_RATE, true);
  view.setUint32(28, SPEECH_SAMPLE_RATE * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  header.set([100, 97, 116, 97], 36); // data
  view.setUint32(40, pcmBytes, true);
  return header;
}

export function speechWavPcm(wav: Uint8Array) {
  const pcm = wav.subarray(SPEECH_WAV_HEADER_SIZE);
  const header = speechWavHeader(pcm.length);
  if (!pcm.length || pcm.length % 2 || wav.length > SPEECH_MAX_AUDIO_BYTES ||
      !header.every((byte, index) => wav[index] === byte)) return undefined;
  return pcm;
}

export function speechFrame(pcm: Uint8Array | number) {
  const size = typeof pcm === "number" ? 0 : pcm.byteLength;
  const frame = new Uint8Array(4 + size);
  new DataView(frame.buffer).setUint32(0, typeof pcm === "number" ? pcm : size);
  if (typeof pcm !== "number") frame.set(pcm, 4);
  return frame;
}
