import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { measureSpeechStartup } from "./speech-metrics";

const send = vi.fn<typeof fetch>();

beforeEach(() => {
  vi.useFakeTimers();
  send.mockReset().mockRejectedValue(new Error("offline"));
  vi.stubGlobal("window", new EventTarget());
  vi.stubGlobal("fetch", send);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test("records the first scheduled output once, even if later chunks fail", () => {
  const controller = new AbortController();
  const startup = measureSpeechStartup("en-GB", controller.signal);
  vi.advanceTimersByTime(1200);
  startup.started("prefetched", 25.4);
  startup.started("streamed");
  startup.failed();
  controller.abort();
  window.dispatchEvent(new Event("pagehide"));
  vi.runAllTimers();
  expect(send).toHaveBeenCalledExactlyOnceWith("/api/v1/ai/speech-metrics", {
    method: "POST", keepalive: true, referrerPolicy: "origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ voice: "en-GB", outcome: "started", playback: "prefetched", latency_ms: 1225 }),
  });
});

test.each(["abort", "pagehide", "timeout", "failed"])("reports %s without a startup time", (reason) => {
  const controller = new AbortController();
  const startup = measureSpeechStartup("en-US", controller.signal);
  if (reason === "abort") controller.abort();
  if (reason === "pagehide") window.dispatchEvent(new Event("pagehide"));
  if (reason === "timeout") vi.advanceTimersByTime(600_000);
  startup.failed();
  startup.started("replay");
  expect(send).toHaveBeenCalledTimes(1);
  expect(JSON.parse(String(send.mock.calls[0][1]?.body))).toEqual({
    voice: "en-US", outcome: ["abort", "pagehide"].includes(reason) ? "cancelled" : reason,
  });
  expect(vi.getTimerCount()).toBe(0);
});

test("a synchronous telemetry error cannot break playback", () => {
  send.mockImplementationOnce(() => { throw new Error("blocked"); });
  const startup = measureSpeechStartup("en-US", new AbortController().signal);
  expect(() => startup.started("download")).not.toThrow();
});
