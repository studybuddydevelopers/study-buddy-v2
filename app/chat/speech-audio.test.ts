import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fetchSpeechAudio } from "./speech-audio";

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
