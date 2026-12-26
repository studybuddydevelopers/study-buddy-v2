import type { SpeechVoice } from "@/lib/ai/speech/voices";

type Playback = "streamed" | "prefetched" | "download" | "replay";
type Result =
  | { outcome: "started"; playback: Playback; latency_ms: number }
  | { outcome: "failed" | "cancelled" | "timeout" };

const timeoutMs = 600_000;

export function measureSpeechStartup(voice: SpeechVoice, signal: AbortSignal) {
  const clickedAt = performance.now();
  let settled = false;
  const cancel = () => finish({ outcome: "cancelled" });
  const timer = setTimeout(() => finish({ outcome: "timeout" }), timeoutMs);
  signal.addEventListener("abort", cancel, { once: true });
  window.addEventListener("pagehide", cancel, { once: true });

  function finish(result: Result) {
    if (settled) return;
    settled = true;
    clearTimeout(timer);
    signal.removeEventListener("abort", cancel);
    window.removeEventListener("pagehide", cancel);
    // Never wait for delivery or retry a report. The audio request is independent.
    try {
      void fetch("/api/v1/ai/speech-metrics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ voice, ...result }),
        keepalive: true,
        referrerPolicy: "origin",
      }).catch(() => {});
    } catch {
      // A browser may block telemetry even while playback is available.
    }
  }

  return {
    started(playback: Playback, outputDelayMs = 0) {
      const latency = Math.round(performance.now() - clickedAt + outputDelayMs);
      if (latency > timeoutMs) return finish({ outcome: "timeout" });
      finish({ outcome: "started", playback, latency_ms: latency });
    },
    failed() {
      finish({ outcome: "failed" });
    },
  };
}
