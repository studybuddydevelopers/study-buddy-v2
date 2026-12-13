import { EventEmitter } from "node:events";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  spawn: vi.fn(),
  readFile: vi.fn(),
  rm: vi.fn(),
  stat: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("node:child_process", () => ({ spawn: mocks.spawn }));
vi.mock("node:fs/promises", () => ({ readFile: mocks.readFile, rm: mocks.rm, stat: mocks.stat }));

function generator() {
  return Object.assign(new EventEmitter(), {
    stderr: new EventEmitter(),
    stdin: Object.assign(new EventEmitter(), { end: vi.fn() }),
    kill: vi.fn(),
  });
}

function successfulGenerator() {
  const child = generator();
  child.stdin.end.mockImplementation(() => queueMicrotask(() => child.emit("close", 0)));
  return child;
}

describe("speech generation", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    mocks.spawn.mockImplementation(successfulGenerator);
    mocks.readFile.mockResolvedValue(Buffer.from("RIFF"));
    mocks.stat.mockResolvedValue({ size: 4 });
    mocks.rm.mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
  });

  it("reads the spoken content without Markdown formatting", async () => {
    const { speechText } = await import("./generate");
    expect(speechText("# Hi **there** ![diagram](img.png) [more](info) [^1]")).toBe("Hi there diagram more");
  });

  it("coalesces a duplicate and refuses excess cold jobs", async () => {
    const active = generator();
    mocks.spawn.mockReturnValueOnce(active);
    const { generateSpeech } = await import("./generate");
    const first = generateSpeech("user", "one", "Hello", "jude");
    const duplicate = generateSpeech("user", "one", "Hello", "jude");
    const queued = generateSpeech("user", "two", "Hello", "idera");
    await expect(generateSpeech("user", "three", "Hello", "jude")).rejects.toThrow("busy");
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
    active.emit("close", 0);
    const results = await Promise.all([first, duplicate, queued]);
    expect(results[0]).toBe(results[1]);
    expect(await generateSpeech("user", "one", "Hello", "jude")).toBe(results[0]);
    expect(mocks.spawn).toHaveBeenCalledTimes(2);
    expect(mocks.rm).toHaveBeenCalledTimes(2);
  });

  it("does not expose application secrets to the model process", async () => {
    vi.stubEnv("OPENAI_API_KEY", "fixture-only-secret");
    vi.stubEnv("STUDY_BUDDY_VOICE_DIR", "/fixture/voices");
    const { generateSpeech } = await import("./generate");
    await generateSpeech("user", "one", "Hello", "jude");
    const [interpreter, , options] = mocks.spawn.mock.calls[0];
    expect(interpreter).toBe("/fixture/voices/.yarn-venv/bin/python");
    expect(options.env.STUDY_BUDDY_VOICE_DIR).toBe("/fixture/voices");
    expect(options.env).not.toHaveProperty("OPENAI_API_KEY");
  });

  it("rejects oversized output and clears the failed job for a retry", async () => {
    mocks.stat.mockResolvedValueOnce({ size: 33 * 1024 * 1024 });
    const { generateSpeech } = await import("./generate");
    await expect(generateSpeech("user", "one", "Hello", "jude")).rejects.toThrow("size limit");
    expect(mocks.readFile).not.toHaveBeenCalled();
    await expect(generateSpeech("user", "one", "Hello", "jude")).resolves.toEqual(Buffer.from("RIFF"));
    expect(mocks.rm).toHaveBeenCalledTimes(2);
  });

  it("evicts old audio once the byte limit is reached", async () => {
    const audio = Buffer.alloc(17 * 1024 * 1024);
    mocks.stat.mockResolvedValue({ size: audio.length });
    mocks.readFile.mockResolvedValue(audio);
    const { generateSpeech } = await import("./generate");
    await generateSpeech("user", "one", "Hello", "jude");
    await generateSpeech("user", "two", "Hello", "jude");
    await generateSpeech("user", "one", "Hello", "jude");
    expect(mocks.spawn).toHaveBeenCalledTimes(3);
  });

  it("times out the model and expires queued work at its deadline", async () => {
    vi.useFakeTimers();
    const child = generator();
    mocks.spawn.mockReturnValueOnce(child);
    const { generateSpeech } = await import("./generate");
    const running = expect(generateSpeech("user", "one", "Hello", "jude")).rejects.toThrow("timed out");
    const queued = expect(generateSpeech("user", "two", "Hello", "jude")).rejects.toThrow("timed out");
    await vi.advanceTimersByTimeAsync(600_000);
    await Promise.all([running, queued]);
    expect(child.kill).toHaveBeenCalledWith("SIGKILL");
    expect(mocks.spawn).toHaveBeenCalledTimes(1);
  });

  it("cleans up when the process fails", async () => {
    const child = generator();
    child.stdin.end.mockImplementation(() => queueMicrotask(() => {
      child.stderr.emit("data", Buffer.from("fixture error"));
      child.emit("close", 1);
    }));
    mocks.spawn.mockReturnValueOnce(child);
    const { generateSpeech } = await import("./generate");
    await expect(generateSpeech("user", "one", "Hello", "jude")).rejects.toThrow("fixture error");
    expect(mocks.rm).toHaveBeenCalledOnce();
  });
});
