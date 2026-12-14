import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  $queryRaw: vi.fn(),
  aiSpeechChunk: { deleteMany: vi.fn() },
  aiSpeechJob: { findUnique: vi.fn(), findFirst: vi.fn(), count: vi.fn(), upsert: vi.fn() },
}));
vi.mock("@/lib/prisma", () => ({
  prisma: { ...store, $transaction: (callback: (tx: typeof store) => unknown) => callback(store) },
}));

import { enqueueSpeechJob, readSpeechJob, speechJobId, speechText } from "./jobs";

const request = { id: "job", messageId: "message", voice: "en-GB" as const };

beforeEach(() => {
  vi.resetAllMocks();
  store.aiSpeechJob.findUnique.mockResolvedValue(null);
  store.aiSpeechJob.count.mockResolvedValue(0);
});

describe("speech job admission", () => {
  it("keeps formatting and citation markers out of the fingerprinted speech text", () => {
    const text = speechText("## **Hello** [read more](https://example.test) [12]\n");
    expect(text).toBe("Hello read more");
    expect(speechJobId("message", "en-GB", text)).not.toBe(speechJobId("message", "en-US", text));
  });

  it("reuses live work for the same reply", async () => {
    const existing = { status: "RUNNING", expiresAt: new Date(Date.now() + 5000), audio: null };
    store.aiSpeechJob.findUnique.mockResolvedValue(existing);
    expect(await enqueueSpeechJob(request)).toBe(existing);
    expect(store.$queryRaw).toHaveBeenCalledOnce();
    expect(store.aiSpeechJob.upsert).not.toHaveBeenCalled();
  });

  it("enforces the queue capacity across replies", async () => {
    store.aiSpeechJob.count.mockResolvedValue(2);
    expect(await enqueueSpeechJob(request)).toBeNull();
    expect(store.aiSpeechJob.count).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ voice: { in: ["en-GB", "en-US"] } }),
    }));
    expect(store.aiSpeechJob.upsert).not.toHaveBeenCalled();
  });

  it("replaces expired work without carrying over audio or a worker lease", async () => {
    store.aiSpeechJob.findUnique.mockResolvedValue({ status: "READY", expiresAt: new Date(0) });
    store.aiSpeechJob.upsert.mockResolvedValue({ status: "QUEUED", audio: null });
    await enqueueSpeechJob(request);
    expect(store.aiSpeechChunk.deleteMany).toHaveBeenCalledWith({ where: { jobId: request.id } });
    expect(store.aiSpeechJob.upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: request.id },
      create: expect.objectContaining(request),
      update: expect.objectContaining({ status: "QUEUED", attempts: 0, leaseToken: null, leaseUntil: null, audio: null }),
    }));
  });

  it("limits reads to unexpired jobs", async () => {
    await readSpeechJob("job");
    expect(store.aiSpeechJob.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: "job", expiresAt: { gt: expect.any(Date) } },
    }));
  });
});
