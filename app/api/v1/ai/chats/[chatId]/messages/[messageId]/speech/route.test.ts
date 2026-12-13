import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextResponse } from "next/server";

const mocks = vi.hoisted(() => ({ auth: vi.fn(), find: vi.fn(), generate: vi.fn(), limit: vi.fn() }));
vi.mock("@/lib/auth", () => ({ requireAiUser: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { aiChatMessage: { findFirst: mocks.find } } }));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimitRules: mocks.limit }));
vi.mock("@/lib/ai/speech/generate", () => ({ generateSpeech: mocks.generate, speechText: (text: string) => text }));
import { POST } from "./route";

const context = { params: Promise.resolve({ chatId: "chat-1", messageId: "message-1" }) };
const request = (voice = "jude") => new Request("http://localhost", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ voice }) });

describe("chat speech", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "true");
    mocks.auth.mockResolvedValue({ dbUser: { id: "user-1" } });
    mocks.find.mockResolvedValue({ content: "Hello" });
    mocks.limit.mockResolvedValue(null);
    mocks.generate.mockResolvedValue(Buffer.from("wave"));
  });
  afterEach(() => vi.unstubAllEnvs());
  it("rejects unsigned users before looking up a message", async () => {
    mocks.auth.mockResolvedValue({ errorResponse: NextResponse.json({}, { status: 401 }) });
    expect((await POST(request(), context))!.status).toBe(401);
    expect(mocks.find).not.toHaveBeenCalled();
  });
  it("keeps generation disabled until the runtime is enabled", async () => {
    vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "false");
    expect((await POST(request(), context))!.status).toBe(503);
    expect(mocks.find).not.toHaveBeenCalled();
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("only looks up completed assistant messages in the user's active chat", async () => {
    mocks.find.mockResolvedValue(null);
    expect((await POST(request(), context))!.status).toBe(404);
    expect(mocks.find).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ role: "ASSISTANT", status: "COMPLETED", chat: { userId: "user-1", deletedAt: null } }) }));
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("uses the requested allowed voice and returns private WAV audio", async () => {
    const response = (await POST(request("idera"), context))!;
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(response.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.generate).toHaveBeenCalledWith("user-1", "message-1", "Hello", "idera");
  });
  it("rejects invalid voices and reports generation failures", async () => {
    expect((await POST(request("other"), context))!.status).toBe(400);
    mocks.generate.mockRejectedValue(new Error("unavailable"));
    expect((await POST(request(), context))!.status).toBe(503);
  });
  it("rejects empty or oversized spoken text before starting generation", async () => {
    mocks.find.mockResolvedValueOnce({ content: "" }).mockResolvedValueOnce({ content: "a".repeat(4001) });
    expect((await POST(request(), context))!.status).toBe(400);
    expect((await POST(request(), context))!.status).toBe(400);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
  it("respects rate limits before starting generation", async () => {
    mocks.limit.mockResolvedValue(NextResponse.json({}, { status: 429 }));
    expect((await POST(request(), context))!.status).toBe(429);
    expect(mocks.generate).not.toHaveBeenCalled();
  });
});
