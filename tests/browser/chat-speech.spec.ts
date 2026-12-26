import { test, expect, isReadAloudPreparation } from "./support";
import { chat } from "./fixture/data";

test("reads a response, caches it and uses the selected voice", async ({ page }) => {
  await page.addInitScript(() => {
    HTMLMediaElement.prototype.play = async function () { this.dispatchEvent(new Event("playing")); };
    HTMLMediaElement.prototype.pause = function () {};
  });
  const reports: unknown[] = [];
  await page.route("**/api/v1/ai/speech-metrics", (route) => {
    reports.push(route.request().postDataJSON());
    return reports.length === 1 ? route.abort() : route.fulfill({ status: 204 });
  });
  let preferred = "en-GB";
  const requests: string[] = [];
  const wav = Buffer.alloc(244);
  wav.write("RIFF", 0); wav.writeUInt32LE(236, 4); wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(24000, 24); wav.writeUInt32LE(48000, 28); wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34); wav.write("data", 36); wav.writeUInt32LE(200, 40);
  await page.route("**/api/v1/settings", (route) => {
    if (route.request().method() === "PATCH") preferred = route.request().postDataJSON().chatVoice;
    return route.fulfill({ json: { settings: { chatVoice: preferred } } });
  });
  await page.route(`**/api/v1/ai/chats/${chat.id}/messages?*`, (route) => route.fulfill({ json: { messages: [{ id: "answer-1", chatId: chat.id, role: "ASSISTANT", content: "Hello", status: "COMPLETED", createdAt: chat.createdAt, citations: [] }] } }));
  await page.route(`**/api/v1/ai/chats/${chat.id}/messages/answer-1/speech`, (route) => {
    if (isReadAloudPreparation(route.request())) return route.fallback();
    requests.push(route.request().postDataJSON().voice);
    return route.fulfill({ status: 202, headers: { "Retry-After": "1" }, json: { status: "preparing" } });
  });
  await page.route(`**/api/v1/ai/chats/${chat.id}/messages/answer-1/speech?*`, (route) => {
    if (isReadAloudPreparation(route.request())) return route.fallback();
    return route.fulfill({ status: 200, contentType: "audio/wav", body: wav });
  });
  await page.goto("/chat");
  const read = page.getByRole("button", { name: "Read response aloud" });
  await read.click();
  const preparing = page.getByRole("status").filter({ hasText: "Preparing audio" });
  await expect(preparing).toBeVisible();
  await expect(preparing).toBeHidden();
  await expect(page.getByRole("button", { name: "Stop reading response" })).toBeVisible();
  await page.getByRole("button", { name: "Stop reading response" }).click();
  await read.click();
  await expect(page.getByRole("button", { name: "Stop reading response" })).toBeVisible();
  expect(requests).toEqual(["en-GB"]);
  await page.getByRole("button", { name: "Chat settings", exact: true }).click();
  await page.getByLabel("Read-aloud voice").selectOption("en-US");
  await expect.poll(() => preferred).toBe("en-US");
  await read.click();
  await expect.poll(() => requests).toEqual(["en-GB", "en-US"]);
  await expect.poll(() => reports).toEqual([
    { outcome: "started", voice: "en-GB", playback: "download", latency_ms: expect.any(Number) },
    { outcome: "started", voice: "en-GB", playback: "replay", latency_ms: expect.any(Number) },
    { outcome: "started", voice: "en-US", playback: "download", latency_ms: expect.any(Number) },
  ]);
});
