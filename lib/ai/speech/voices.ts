export const SPEECH_VOICES = [
  { value: "en-GB", label: "British English" },
  { value: "en-US", label: "American English" },
] as const;

export type SpeechVoice = (typeof SPEECH_VOICES)[number]["value"];
export const DEFAULT_SPEECH_VOICE = SPEECH_VOICES[0].value;
export const SPEECH_VOICE_IDS = SPEECH_VOICES.map(({ value }) => value);

export function isSpeechVoice(value: unknown): value is SpeechVoice {
  return SPEECH_VOICE_IDS.some((voice) => voice === value);
}

export function parseSpeechVoice(value: unknown): SpeechVoice | undefined {
  if (isSpeechVoice(value)) return value;
  if (value === "jude") return "en-GB";
  if (value === "idera") return "en-US";
}
