import { NextResponse } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  find: vi.fn(),
  limit: vi.fn(),
  enqueue: vi.fn(),
  lookup: vi.fn(),
}));

vi.mock("@/lib/auth", () => ({ requireAiUser: mocks.auth }));
vi.mock("@/lib/prisma", () => ({ prisma: { aiChatMessage: { findFirst: mocks.find } } }));
vi.mock("@/lib/security/rate-limit", () => ({ enforceRateLimitRules: mocks.limit }));
vi.mock("@/lib/ai/speech/jobs", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/ai/speech/jobs")>()),
  enqueueSpeechJob: mocks.enqueue,
  readSpeechJob: mocks.lookup,
}));

import { GET, POST } from "./route";

const context = { params: Promise.resolve({ chatId: "chat-1", messageId: "message-1" }) };
const endpoint = "https://example.test/api/v1/ai/chats/chat-1/messages/message-1/speech";
const request = (voice = "en-GB") => new Request(endpoint, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ voice }),
});
const poll = () => new Request(endpoint + "?voice=en-US");

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "true");
  mocks.auth.mockResolvedValue({ dbUser: { id: "user-1" } });
  mocks.find.mockResolvedValue({ content: "Hello" });
  mocks.limit.mockResolvedValue(null);
  mocks.enqueue.mockResolvedValue({ status: "QUEUED", audio: null });
});

afterEach(() => vi.unstubAllEnvs());

describe("read-aloud queue route", () => {
  it("requires an eligible signed-in learner even when polling", async () => {
    mocks.auth.mockResolvedValue({ errorResponse: NextResponse.json({}, { status: 401 }) });
    expect((await POST(request(), context)).status).toBe(401);
    expect((await GET(poll(), context)).status).toBe(401);
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("keeps the queue inaccessible while read-aloud is disabled", async () => {
    vi.stubEnv("STUDY_BUDDY_CHAT_SPEECH_ENABLED", "false");
    expect((await POST(request(), context)).status).toBe(503);
    expect((await GET(poll(), context)).status).toBe(503);
    expect(mocks.find).not.toHaveBeenCalled();
  });

  it("requires ownership and an active chat on both requests", async () => {
    mocks.find.mockResolvedValue(null);
    expect((await POST(request(), context)).status).toBe(404);
    expect((await GET(poll(), context)).status).toBe(404);
    expect(mocks.find).toHaveBeenCalledTimes(2);
    expect(mocks.find).toHaveBeenLastCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        role: "ASSISTANT", status: "COMPLETED",
        chat: { userId: "user-1", deletedAt: null },
      }),
    }));
    expect(mocks.lookup).not.toHaveBeenCalled();
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it("maps a retired voice to the new queue and uses the same content key for polling", async () => {
    const queued = await POST(request("idera"), context);
    expect(queued.status).toBe(202);
    expect(queued.headers.get("retry-after")).toBe("2");
    expect(await queued.json()).toEqual({ status: "preparing" });
    const input = mocks.enqueue.mock.calls[0][0];
    expect(input).toMatchObject({ messageId: "message-1", voice: "en-US" });
    expect(input).not.toHaveProperty("text");

    mocks.lookup.mockResolvedValue({ status: "READY", audio: Buffer.from("RIFF") });
    const ready = await GET(poll(), context);
    expect(mocks.lookup).toHaveBeenCalledWith(input.id);
    expect(ready.status).toBe(200);
    expect(ready.headers.get("content-type")).toBe("audio/wav");
    expect(ready.headers.get("cache-control")).toBe("private, no-store");
    expect(await ready.text()).toBe("RIFF");
  });

  it("returns the current reply rather than cached audio for an older version", async () => {
    await POST(request("en-US"), context);
    mocks.find.mockResolvedValue({ content: "An updated reply" });
    mocks.lookup.mockResolvedValue(null);
    expect((await GET(poll(), context)).status).toBe(410);
    expect(mocks.lookup.mock.calls[0][0]).not.toBe(mocks.enqueue.mock.calls[0][0].id);
  });

  it("rejects invalid voices, empty replies and oversized replies before queueing", async () => {
    expect((await POST(request("other"), context)).status).toBe(400);
    mocks.find.mockResolvedValueOnce({ content: "" }).mockResolvedValueOnce({ content: "a".repeat(4001) });
    expect((await POST(request(), context)).status).toBe(400);
    expect((await POST(request(), context)).status).toBe(400);
    expect(mocks.enqueue).not.toHaveBeenCalled();
  });

  it("enforces rate limits before queueing and handles a full queue", async () => {
    mocks.limit.mockResolvedValueOnce(NextResponse.json({}, { status: 429 }));
    expect((await POST(request(), context)).status).toBe(429);
    expect(mocks.enqueue).not.toHaveBeenCalled();
    mocks.enqueue.mockResolvedValueOnce(null);
    expect((await POST(request(), context)).status).toBe(503);
  });
});
