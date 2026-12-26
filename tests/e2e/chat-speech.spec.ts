import { PrismaClient } from "@prisma/client";
import { test, expect } from "@playwright/test";
import { speechJobId } from "../../lib/ai/speech/jobs";
import { SPEECH_EVENT_STREAM_TYPE } from "../../lib/ai/speech/pcm";
import fixtureUsers from "./support/fixture-users.json";

const origin = "http://127.0.0.1:3200";
const prepareLabel = "Prepare the latest reply for faster read-aloud while chat is open";

test("a signed-in learner hears the first phrase and can replay both voices", async ({ page }, testInfo) => {
  test.setTimeout(90_000);
  const database = new PrismaClient({ datasourceUrl: process.env.E2E_DATABASE_URL });
  await database.userSettings.update({ where: { userId: fixtureUsers.learner.id }, data: { chatVoice: "jude" } });
  const chat = await database.aiChat.create({
    data: {
      userId: fixtureUsers.learner.id,
      title: "Speech test",
      messages: { create: { role: "ASSISTANT", content: "Hello, welcome to Study Buddy. Let us work through this question together, one step at a time." } },
    },
    include: { messages: true },
  });

  try {
    await page.addInitScript(() => {
      const original = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        original.apply(this, args);
        const data = document.documentElement.dataset;
        data.speechStarted ??= String(performance.now());
      };
    });
    const login = await page.request.post("/api/v1/login", {
      headers: { Origin: origin },
      data: { identifier: fixtureUsers.learner.email, password: fixtureUsers.learner.password },
    });
    expect(login.status()).toBe(200);
    expect((await (await page.request.get("/api/v1/settings")).json()).settings.chatVoice).toBe("en-GB");
    const endpoint = `/api/v1/ai/chats/${chat.id}/messages/${chat.messages[0].id}/speech`;
    // Keep this first click on demand even if the default preparation starts
    // before the learner has opened settings and unchecked the option.
    await page.route(`**${endpoint}`, (route) =>
      route.request().method() === "POST" && route.request().postDataJSON()?.prepareOpening
        ? route.fulfill({ status: 204 })
        : route.continue());
    await page.goto("/chat");
    await expect(page.getByText("Let us work through this question together", { exact: false })).toBeVisible();
    const settings = page.getByRole("button", { name: "Chat settings", exact: true });
    await settings.click();
    const prepare = page.getByRole("checkbox", { name: prepareLabel });
    await prepare.uncheck();
    await expect(prepare).not.toBeChecked();
    await settings.click();
    await page.unroute(`**${endpoint}`);
    let browserPosts = 0;
    page.on("request", (request) => {
      if (request.url().endsWith(endpoint) && request.method() === "POST") browserPosts++;
    });

    const read = page.getByRole("button", { name: "Read response aloud" });
    const stop = page.getByRole("button", { name: "Stop reading response" });
    const playNewVoice = async (voice: "en-GB" | "en-US") => {
      await page.evaluate(() => {
        const data = document.documentElement.dataset;
        delete data.speechStarted;
        document.addEventListener("click", () => {
          data.speechClicked = String(performance.now());
        }, { capture: true, once: true });
      });
      const startup = page.waitForResponse("**/api/v1/ai/speech-metrics");
      const opened = page.waitForResponse((response) => response.url().endsWith(endpoint) && response.request().method() === "POST");
      await read.click();
      const stream = await opened;
      expect(stream.status()).toBe(200);
      expect(stream.headers()["content-type"]).toBe(SPEECH_EVENT_STREAM_TYPE);
      await expect.poll(() => page.evaluate(() => document.documentElement.dataset.speechStarted)).toBeDefined();
      const timeToPlaybackMs = await page.evaluate(() => {
        const { speechClicked, speechStarted } = document.documentElement.dataset;
        return Math.round(Number(speechStarted) - Number(speechClicked));
      });
      await testInfo.attach(voice + "-timing", {
        body: JSON.stringify({ timeToPlaybackMs }),
        contentType: "application/json",
      });
      if (!process.env.STUDY_BUDDY_VOICE_PYTHON) {
        const job = await database.aiSpeechJob.findFirstOrThrow({ where: { messageId: chat.messages[0].id, voice } });
        expect(job.status).toBe("RUNNING");
        expect(await database.aiSpeechChunk.count({ where: { jobId: job.id } })).toBe(1);
      }
      const report = await startup;
      expect(report.status()).toBe(204);
      expect(report.request().postDataJSON()).toEqual({
        voice, outcome: "started", playback: "streamed", latency_ms: expect.any(Number),
      });
      await expect(read).toBeVisible();
      await expect(page.getByText(/speech is unavailable|playback was interrupted/i)).toHaveCount(0);
      const cached = await page.request.post(endpoint, { headers: { Origin: origin }, data: { voice } });
      expect(cached.status()).toBe(200);
      const audio = await cached.body();
      expect(audio.toString("ascii", 0, 4)).toBe("RIFF");
      if (!process.env.STUDY_BUDDY_VOICE_PYTHON) {
        const job = await database.aiSpeechJob.findFirstOrThrow({ where: { messageId: chat.messages[0].id, voice } });
        expect(job.attempts).toBe(voice === "en-GB" ? 2 : 1);
      }
      await testInfo.attach(voice, { body: audio, contentType: "audio/wav" });
      return audio;
    };

    const british = await playNewVoice("en-GB");
    await read.click();
    await expect(stop).toBeVisible();
    expect(browserPosts).toBe(1);
    await stop.click();
    await expect(read).toBeVisible();

    await page.getByRole("button", { name: "Chat settings", exact: true }).click();
    await page.getByLabel("Read-aloud voice").selectOption("en-US");
    await expect.poll(async () =>
      (await database.userSettings.findUnique({ where: { userId: fixtureUsers.learner.id } }))?.chatVoice
    ).toBe("en-US");
    const american = await playNewVoice("en-US");
    expect(american.equals(british)).toBe(false);
    if (!process.env.STUDY_BUDDY_VOICE_PYTHON) {
      expect(american.readUInt32LE(46)).toBe(british.readUInt32LE(46));
    }
    expect(browserPosts).toBe(2);

    await page.reload();
    await page.getByRole("button", { name: "Chat settings", exact: true }).click();
    await expect(page.getByLabel("Read-aloud voice")).toHaveValue("en-US");
  } finally {
    await database.aiChat.delete({ where: { id: chat.id } });
    await database.$disconnect();
  }
});


test("the latest reply prepares by default and waits for a click to play", async ({ page }) => {
  const database = new PrismaClient({ datasourceUrl: process.env.E2E_DATABASE_URL });
  const voice = "en-US";
  const content = "Welcome to Study Buddy. We will read the rest of this reply when you press play.";
  await database.userSettings.update({ where: { userId: fixtureUsers.learner.id }, data: { chatVoice: voice } });
  const chat = await database.aiChat.create({
    data: {
      userId: fixtureUsers.learner.id,
      title: "Prepared speech test",
      messages: { create: { role: "ASSISTANT", content } },
    },
    include: { messages: true },
  });
  const messageId = chat.messages[0].id;
  const openingId = speechJobId(messageId, voice, content, true);
  const fullId = speechJobId(messageId, voice, content);
  let allowContinuation = () => {};
  const continuation = new Promise<void>((resolve) => { allowContinuation = resolve; });
  try {
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        start.apply(this, args);
        const data = document.documentElement.dataset;
        data.readAloudSamples = String(Number(data.readAloudSamples ?? 0) + (this.buffer?.length ?? 0));
      };
      const readBuffer = Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer = async function () {
        const result = await readBuffer.call(this);
        if (this.url.includes("opening=true") && this.headers.get("content-type") === "audio/wav") {
          document.documentElement.dataset.readAloudOpeningCached = "true";
        }
        return result;
      };
    });
    const endpoint = `/api/v1/ai/chats/${chat.id}/messages/${messageId}/speech`;
    await page.route(`**${endpoint}*`, async (route) => {
      if (route.request().method() === "POST" && !route.request().postDataJSON().prepareOpening) {
        await continuation;
      }
      await route.continue();
    });
    const login = await page.request.post("/api/v1/login", {
      headers: { Origin: origin },
      data: { identifier: fixtureUsers.learner.email, password: fixtureUsers.learner.password },
    });
    expect(login.status()).toBe(200);
    await page.goto("/chat");
    const read = page.getByRole("button", { name: "Read response aloud" });
    await expect(read).toBeVisible();
    const settings = page.getByRole("button", { name: "Chat settings", exact: true });
    await settings.click();
    await expect(page.getByRole("checkbox", { name: prepareLabel })).toBeChecked();
    await settings.click();
    await expect.poll(async () => (
      await database.aiSpeechJob.findUnique({ where: { id: openingId }, select: { status: true } })
    )?.status).toBe("READY");
    const opening = await database.aiSpeechJob.findUniqueOrThrow({ where: { id: openingId } });
    expect(await database.aiSpeechJob.findUnique({ where: { id: fullId } })).toBeNull();
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.readAloudOpeningCached)).toBe("true");
    const scheduledSamples = () => page.evaluate(() => Number(document.documentElement.dataset.readAloudSamples ?? 0));
    expect(await scheduledSamples()).toBe(0);
    const startup = page.waitForResponse("**/api/v1/ai/speech-metrics");

    await read.click();
    await expect(page.getByRole("button", { name: "Stop reading response" })).toBeVisible();
    await expect.poll(scheduledSamples).toBe((opening.audio!.length - 44) / 2);
    const report = await startup;
    expect(report.status()).toBe(204);
    expect(report.request().postDataJSON()).toMatchObject({ outcome: "started", playback: "prefetched" });
    allowContinuation();
    await expect.poll(async () => (
      await database.aiSpeechJob.findUnique({ where: { id: fullId }, select: { status: true } })
    )?.status).toBe("READY");
    const full = await database.aiSpeechJob.findUniqueOrThrow({ where: { id: fullId } });
    expect(full.audio!.length).toBeGreaterThan(opening.audio!.length);
    expect(full.audio!.subarray(44, opening.audio!.length)).toEqual(opening.audio!.subarray(44));
    await expect.poll(scheduledSamples).toBe((full.audio!.length - 44) / 2);
  } finally {
    allowContinuation();
    await database.aiChat.delete({ where: { id: chat.id } });
    await database.$disconnect();
  }
});
