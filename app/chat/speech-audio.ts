import type { SpeechVoice } from "@/lib/ai/speech/voices";

export async function fetchSpeechAudio(endpoint: string, voice: SpeechVoice, signal: AbortSignal) {
  const statusUrl = `${endpoint}?voice=${voice}`;
  const deadline = Date.now() + 10 * 60_000;
  let response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voice }),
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
  if (!response.ok || response.headers.get("content-type") !== "audio/wav") {
    const data = await response.json().catch(() => null);
    throw new Error(typeof data?.error === "string" ? data.error : "Could not read this response aloud. Please try again.");
  }
  return response.blob();
}
