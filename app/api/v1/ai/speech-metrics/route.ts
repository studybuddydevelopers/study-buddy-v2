import { isSpeechVoice } from "@/lib/ai/speech/voices";
import { requireAiUser } from "@/lib/auth";
import { enforceRateLimitRules } from "@/lib/security/rate-limit";
import { parseJsonObjectRequest } from "@/lib/security/request-body";

function empty(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (process.env.STUDY_BUDDY_CHAT_SPEECH_ENABLED !== "true") return empty(404);
  if (request.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "application/json") {
    return empty(415);
  }
  const auth = await requireAiUser();
  if ("errorResponse" in auth) return auth.errorResponse ?? empty(401);
  const limited = await enforceRateLimitRules([
    { scope: "speech-metrics:account", identifier: auth.dbUser.id, limit: 60, windowMs: 60_000 },
  ]);
  if (limited) return limited;

  const parsed = await parseJsonObjectRequest(request, 256);
  if (!parsed.ok) return parsed.response;
  const { voice, outcome, playback, latency_ms: ms } = parsed.data;
  const fields = Object.keys(parsed.data).length;
  if (!isSpeechVoice(voice)) return empty(400);

  // Only emit bounded values. Never spread the incoming body into a log.
  const event = { level: "info", message: "Read-aloud startup", event: "read_aloud_startup", voice };
  if (outcome === "started") {
    if (fields !== 4 || typeof ms !== "number" || !Number.isInteger(ms) || ms < 0 || ms > 600_000 ||
        (playback !== "streamed" && playback !== "prefetched" && playback !== "download" && playback !== "replay")) {
      return empty(400);
    }
    const target = ms <= 1_500 ? "fast" : ms <= 15_000 ? "within_15s" : "late";
    console.info(JSON.stringify({ ...event, outcome, playback, latency_ms: ms, target }));
  } else {
    if (fields !== 2 || (outcome !== "failed" && outcome !== "cancelled" && outcome !== "timeout")) {
      return empty(400);
    }
    console.info(JSON.stringify({ ...event, outcome }));
  }
  return empty(204);
}
