import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SPEECH_EVENT_STREAM_TYPE, SPEECH_STREAM_DONE, SPEECH_STREAM_FAILED, SPEECH_STREAM_TYPE, speechFrame } from "@/lib/ai/speech/pcm";
import { fetchSpeechAudio, readSpeechStream } from "./speech-audio";

const endpoint = "/api/speech";
const fetchMock = vi.fn();
const wav = () => new Response("RIFF", { headers: { "Content-Type": "audio/wav" } });
const pending = (retryAfter = "5") => new Response(null, {
  status: 202,
  headers: { "Retry-After": retryAfter },
});

beforeEach(() => {
  vi.useFakeTimers();
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("queued read-aloud playback", () => {
  it("returns cached audio immediately", async () => {
    fetchMock.mockResolvedValueOnce(wav());
    const blob = await fetchSpeechAudio(endpoint, "en-GB", new AbortController().signal);
    expect(await blob.text()).toBe("RIFF");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("polls the same voice at the interval while audio is preparing", async () => {
    fetchMock.mockResolvedValueOnce(pending("1")).mockResolvedValueOnce(pending("1")).mockResolvedValueOnce(wav());
    const status = fetchSpeechAudio(endpoint, "en-US", new AbortController().signal);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(await (await status).text()).toBe("RIFF");
    expect(fetchMock).toHaveBeenNthCalledWith(2, endpoint + "?voice=en-US", expect.objectContaining({ cache: "no-store" }));
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("stops polling after the listener cancels", async () => {
    fetchMock.mockResolvedValueOnce(pending());
    const controller = new AbortController();
    const result = fetchSpeechAudio(endpoint, "en-GB", controller.signal);
    const rejected = expect(result).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await rejected;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("stops polling when the job fails or expires", async () => {
    fetchMock.mockResolvedValueOnce(pending("1")).mockResolvedValueOnce(
      Response.json({ error: "This request expired." }, { status: 410 }),
    );
    const result = fetchSpeechAudio(endpoint, "en-GB", new AbortController().signal);
    const rejected = expect(result).rejects.toThrow("This request expired.");
    await vi.advanceTimersByTimeAsync(1000);
    await rejected;
  });

  it("rejects an unexpected response type rather than trying to play it", async () => {
    fetchMock.mockResolvedValueOnce(new Response("<html></html>"));
    await expect(fetchSpeechAudio(endpoint, "en-GB", new AbortController().signal))
      .rejects.toThrow("Could not read");
  });

  it("gives up if the server keeps reporting a pending job", async () => {
    fetchMock.mockImplementation(async () => pending("99"));
    const result = fetchSpeechAudio(endpoint, "en-GB", new AbortController().signal);
    const rejected = expect(result).rejects.toThrow("Audio is taking too long");
    await vi.advanceTimersByTimeAsync(600_000);
    await rejected;
  });
});

describe("progressive read-aloud", () => {
  it.each([SPEECH_STREAM_TYPE, SPEECH_EVENT_STREAM_TYPE])(
    "plays a split %s frame before completion and reconstructs one cached WAV",
    async (contentType) => {
      let controller!: ReadableStreamDefaultController<Uint8Array>;
      const stream = new ReadableStream<Uint8Array>({ start: (value) => { controller = value; } });
      fetchMock.mockResolvedValueOnce(new Response(stream, { headers: { "Content-Type": contentType } }));
      const frame = (value: Uint8Array | number) => {
        const bytes = speechFrame(value);
        if (contentType === SPEECH_STREAM_TYPE) return bytes;
        return new TextEncoder().encode(`data: ${Buffer.from(bytes).toString("base64")}\n\n`);
      };
      let firstPlayed!: () => void;
      const first = new Promise<void>((resolve) => { firstPlayed = resolve; });
      const playChunk = vi.fn(() => firstPlayed());
      const playing = fetchSpeechAudio(endpoint, "en-GB", new AbortController().signal, playChunk);

      const opening = frame(new Uint8Array([1, 2]));
      controller.enqueue(opening.subarray(0, 3));
      controller.enqueue(opening.subarray(3));
      await first;
      expect(playChunk).toHaveBeenCalledExactlyOnceWith(new Uint8Array([1, 2]));

      controller.enqueue(frame(new Uint8Array([3, 4])));
      controller.enqueue(frame(SPEECH_STREAM_DONE));
      controller.close();
      const wave = await playing;
      expect(wave.type).toBe("audio/wav");
      expect([...new Uint8Array(await wave.arrayBuffer()).slice(44)]).toEqual([1, 2, 3, 4]);
      expect(playChunk).toHaveBeenCalledTimes(2);
      expect(fetchMock).toHaveBeenCalledOnce();
    },
  );

  it("reports a failed job after an opening phrase without caching incomplete audio", async () => {
    const playChunk = vi.fn();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(speechFrame(new Uint8Array([1, 2])));
        controller.enqueue(speechFrame(SPEECH_STREAM_FAILED));
        controller.close();
      },
    });
    await expect(readSpeechStream(stream, playChunk)).rejects.toThrow("Speech is unavailable");
    expect(playChunk).toHaveBeenCalledOnce();
  });

  it("requires the completion marker before treating the audio as replayable", async () => {
    const stream = new Response(speechFrame(new Uint8Array([1, 2]))).body!;
    await expect(readSpeechStream(stream, vi.fn())).rejects.toThrow("Audio playback was interrupted");
  });
});
