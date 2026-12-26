import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { POST } from "./route";

const { auth, limit } = vi.hoisted(() => ({ auth: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAiUser: auth }));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimitRules: limit }));

const sample = { voice: "en-GB", playback: "streamed", outcome: "started", latency_ms: 1500 };

function post(body: unknown, type = "application/json") {
  return POST(new Request("https://example.test/api/v1/ai/speech-metrics", {
    method: "POST", headers: { "Content-Type": type }, body: JSON.stringify(body),
  }));
}

beforeEach(() => {
  vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "true");
  vi.spyOn(console, "info").mockImplementation(() => {});
  auth.mockResolvedValue({ dbUser: { id: "private" } });
  limit.mockResolvedValue(null);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

test.each([[0, "fast"], [1500, "fast"], [1501, "within_15s"], [15000, "within_15s"], [15001, "late"]] as const)(
  "derives the target at %i ms without logging account details", async (ms, target) => {
    expect((await post({ ...sample, latency_ms: ms })).status).toBe(204);
    expect(limit).toHaveBeenCalledWith([expect.objectContaining({ identifier: "private" })]);
    expect(JSON.parse(vi.mocked(console.info).mock.calls[0][0])).toEqual({
      event: "read_aloud_startup", level: "info", message: "Read-aloud startup", ...sample, latency_ms: ms, target,
    });
  },
);

test.each(["cancelled", "failed", "timeout"])("keeps %s outside the latency distribution", async (outcome) => {
  expect((await post({ voice: "en-US", outcome })).status).toBe(204);
  expect(JSON.parse(vi.mocked(console.info).mock.calls[0][0])).not.toHaveProperty("latency_ms");
});

test("rejects arbitrary fields, invalid combinations and out-of-range data without logging", async () => {
  for (const body of [
    { ...sample, content: "private" }, { ...sample, outcome: "failed" }, { ...sample, playback: "unknown" },
    { ...sample, voice: "unknown" }, { voice: "en-US", outcome: "unbounded" }, [sample],
    ...[-1, 600001, 1.5, "1200", null].map((latency_ms) => ({ ...sample, latency_ms })),
  ]) expect((await post(body)).status).toBe(400);
  expect((await post(sample, "text/plain")).status).toBe(415);
  expect((await post({ text: "a".repeat(257) })).status).toBe(413);
  expect(console.info).not.toHaveBeenCalled();
});

test("respects feature availability, AI access and throttling", async () => {
  auth.mockResolvedValueOnce({ errorResponse: new Response(null, { status: 403 }) });
  expect((await post(sample)).status).toBe(403);
  limit.mockResolvedValueOnce(new Response(null, { status: 429 }));
  expect((await post(sample)).status).toBe(429);
  vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "false");
  expect((await post(sample)).status).toBe(404);
  expect(console.info).not.toHaveBeenCalled();
});
