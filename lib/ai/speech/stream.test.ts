import { beforeEach, describe, expect, it, vi } from "vitest";
import { SPEECH_STREAM_DONE, SPEECH_STREAM_FAILED, SPEECH_STREAM_IDLE, speechFrame } from "./pcm";
import { streamSpeech } from "./stream";

const { query } = vi.hoisted(() => ({ query: vi.fn() }));
vi.mock("@/lib/prisma", () => ({ prisma: { $queryRaw: query } }));

const input = {
  id: "job",
  userId: "learner",
  createdAt: new Date(),
  messageUpdatedAt: new Date(),
  expiresAt: new Date(Date.now() + 60_000),
};

const pcm = new Uint8Array([1, 2]);
const adult = new Date("2000-01-01");

beforeEach(() => query.mockReset());

describe("read-aloud streaming", () => {
  it("delivers a running job's audio followed by the completed WAV tail", async () => {
    query.mockResolvedValueOnce([{ status: "RUNNING", pcm, dateOfBirth: adult }]);
    query.mockResolvedValueOnce([{ status: "READY", pcm, dateOfBirth: adult }]);
    query.mockResolvedValueOnce([{ status: "READY", pcm: null, dateOfBirth: adult }]);

    const response = streamSpeech(input, new AbortController().signal)!;
    const reader = response.body!.getReader();
    expect(response.headers.get("cache-control")).toBe("private, no-store, no-transform");
    expect((await reader.read()).value).toEqual(speechFrame(SPEECH_STREAM_IDLE));
    expect((await reader.read()).value).toEqual(speechFrame(pcm));
    expect((await reader.read()).value).toEqual(speechFrame(pcm));
    expect((await reader.read()).value).toEqual(speechFrame(SPEECH_STREAM_DONE));
    expect((await reader.read()).done).toBe(true);
  });

  it("terminates when access to the message is lost after the first phrase", async () => {
    query.mockResolvedValueOnce([{ status: "RUNNING", pcm, dateOfBirth: adult }]);
    query.mockResolvedValueOnce([]);

    const response = streamSpeech(input, new AbortController().signal)!;
    const reader = response.body!.getReader();
    await reader.read();
    expect((await reader.read()).value).toEqual(speechFrame(pcm));
    expect((await reader.read()).value).toEqual(speechFrame(SPEECH_STREAM_FAILED));
    expect((await reader.read()).done).toBe(true);
  });

  it("limits concurrent streams for the same learner and frees the slot on stop", async () => {
    query.mockResolvedValue([]);
    const request = new AbortController();
    const response = streamSpeech(input, request.signal)!;
    expect(streamSpeech(input, new AbortController().signal)).toBeNull();
    request.abort();
    await response.body!.cancel();
    const resumed = streamSpeech(input, new AbortController().signal);
    expect(resumed).not.toBeNull();
    await resumed!.body!.cancel();
  });
});
