import { mkdir, open } from "node:fs/promises";
import { PrismaClient } from "@prisma/client";
import { expect, test } from "@playwright/test";
import { speechJobId } from "../../lib/ai/speech/jobs";
import { speechPhrases } from "../../lib/ai/speech/phrases";
import { validateE2eDatabaseUrl } from "../../scripts/e2e-database-url.cjs";
import fixtureUsers from "./support/fixture-users.json";

const origin = "http://127.0.0.1:3200";
const corpus = [
  "Welcome to Study Buddy.",
  "One quarter of twelve is three.",
  "Two hundred naira buys four oranges.",
  "Imagine you are at a market in Abuja. One basket costs nine hundred naira, and another costs six hundred naira.",
  "Think about how a cell uses energy. Glucose breaks down during respiration and releases energy for the cell.",
  "A rectangle that is four centimetres long and three centimetres wide has an area of twelve square centimetres.",
  "First, write both prices in naira. Then divide the total by the number of pupils sharing the cost.",
  "The numerator tells us how many equal parts we are counting. The denominator tells us how many parts make the whole.",
  "If the mass is two kilograms, multiplying by three gives six kilogram metres per second.",
  "Try comparing the two fractions. They have different denominators, so find a common denominator before you add them.",
  "Photosynthesis takes place in chloroplasts.",
  "The graph rises for the first three seconds, falls to zero and then stays flat.",
  "Use the distance between the two points to explain how the speed changes. Check your units in the final answer.",
  "For question five, start with the equation for pressure. Pressure is force divided by area.",
  "A litre contains one thousand millilitres.",
  "Lagos and Abuja both experience a rainy season, although the timing and amount of rainfall can differ.",
];

type Trial = {
  trial: number;
  voice: "en-GB" | "en-US";
  sample: number;
  freshMs?: number;
  replayMs?: number;
  largestGapMs?: number;
  error?: "fresh-or-cache" | "replay" | "chat-recovery";
};

function stats(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const percentile = (rank: number) => sorted[Math.ceil(rank * sorted.length) - 1] ?? null;
  return {
    count: values.length,
    medianMs: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    within1500Ms: values.filter((value) => value <= 1_500).length,
  };
}

test("measure read-aloud startup and cached replay in a real browser", async ({ page }) => {
  const mode = process.env.SPEECH_LATENCY_MODE ?? "fresh";
  if (mode !== "fresh" && mode !== "prepared" && mode !== "prefetched") {
    throw new Error("Select fresh, prepared or prefetched latency.");
  }
  const prepared = mode !== "fresh";
  const prefetched = mode === "prefetched";
  const rateLimitBatchSize = 20;
  const batchSize = prefetched ? 1 : rateLimitBatchSize;
  const samples = prepared ? corpus.map((text) => speechPhrases(text)[0]) : corpus;
  const preparedWavs = new Map<string, Buffer>();
  const trials = Number(process.env.SPEECH_LATENCY_TRIALS ?? "1000");
  if (!Number.isInteger(trials) || trials < 2 || trials > 2_000) throw new Error("Use 2–2000 trials.");
  const { url } = validateE2eDatabaseUrl(process.env.E2E_DATABASE_URL);
  const db = new PrismaClient({ datasourceUrl: url.toString() });
  const folder = "output/speech-latency";
  await mkdir(folder, { recursive: true });
  const evidence = await open(`${folder}/${Date.now()}.jsonl`, "wx", 0o600);
  const observations: Trial[] = [];

  async function record(observation: Trial) {
    observations.push(observation);
    await evidence.writeFile(JSON.stringify(observation) + "\n");
  }

  try {
    if (mode === "fresh") {
      // Exclude the default warm-up while the browser loads the chat and
      // before the benchmark can turn preparation off in settings.
      await page.route(
        (url) => url.pathname.endsWith("/speech"),
        (route) => route.request().method() === "POST" && route.request().postDataJSON()?.prepareOpening
          ? route.fulfill({ status: 204 })
          : route.continue(),
      );
    }
    if (mode === "prepared") {
      await page.route(
        (url) => url.pathname.endsWith("/speech") && url.searchParams.get("opening") === "true",
        (route) => route.fulfill({ status: 204 }),
      );
    }
    await page.addInitScript(() => {
      const start = AudioBufferSourceNode.prototype.start;
      AudioBufferSourceNode.prototype.start = function (...args) {
        start.apply(this, args);
        const data = document.documentElement.dataset;
        if (!data.speechClicked || !this.buffer) return;
        const audioTime = Math.max(this.context.currentTime, args[0] ?? 0);
        const latency = this.context instanceof AudioContext
          ? (this.context.baseLatency ?? 0) + (this.context.outputLatency ?? 0)
          : 0;
        data.speechFreshMs ??= String(Math.round(
          performance.now() - Number(data.speechClicked) + 1_000 * (audioTime - this.context.currentTime + latency),
        ));
        if (data.speechEnd) {
          data.speechGapMs = String(Math.max(
            Number(data.speechGapMs ?? 0), Math.round((audioTime - Number(data.speechEnd)) * 1_000),
          ));
        }
        data.speechEnd = String(audioTime + this.buffer.duration);
      };

      const readArrayBuffer = Response.prototype.arrayBuffer;
      Response.prototype.arrayBuffer = async function () {
        const bytes = await readArrayBuffer.call(this);
        if (this.url.includes("opening=true") && this.headers.get("content-type") === "audio/wav") {
          document.documentElement.dataset.speechOpeningCached = "true";
        }
        return bytes;
      };

      const objectUrl = URL.createObjectURL;
      URL.createObjectURL = function (blob) {
        if (blob instanceof Blob && blob.type === "audio/wav") {
          document.documentElement.dataset.speechCached = "true";
        }
        return objectUrl.call(URL, blob);
      };

      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener("playing", () => {
          const data = document.documentElement.dataset;
          if (data.speechClicked) data.speechReplayMs = String(Math.round(performance.now() - Number(data.speechClicked)));
        }, { once: true });
        return play.call(this);
      };

      document.addEventListener("click", ({ target }) => {
        if (!(target instanceof Element) || !target.closest('button[aria-label="Read response aloud"]')) return;
        const data = document.documentElement.dataset;
        for (const key of ["speechFreshMs", "speechReplayMs", "speechCached", "speechEnd", "speechGapMs"]) {
          delete data[key];
        }
        data.speechClicked = String(performance.now());
      }, { capture: true });
    });
    const login = await page.request.post("/api/v1/login", {
      headers: { Origin: origin },
      data: { identifier: fixtureUsers.learner.email, password: fixtureUsers.learner.password },
    });
    expect(login.status()).toBe(200);

    if (prepared) {
      // Render each synthetic opening once through the real worker. Reuse
      // those exact bytes for repeats so the timing starts with a ready opening.
      for (const voice of ["en-GB", "en-US"] as const) {
        await db.rateLimitBucket.deleteMany({ where: { scope: "chat-speech:prepare" } });
        const calibration = await db.aiChat.create({
          data: { userId: fixtureUsers.learner.id, title: "Read-aloud calibration" },
        });
        try {
          for (const [index, content] of samples.entries()) {
            const message = await db.aiChatMessage.create({
              data: { chatId: calibration.id, role: "ASSISTANT", content },
            });
            const response = await page.request.post(
              `/api/v1/ai/chats/${calibration.id}/messages/${message.id}/speech`,
              { headers: { Origin: origin }, data: { voice, prepareOpening: true } },
            );
            expect(response.status()).toBe(204);
            const id = speechJobId(message.id, voice, content, true);
            await expect.poll(async () => (
              await db.aiSpeechJob.findUnique({ where: { id }, select: { status: true } })
            )?.status).toBe("READY");
            const { audio } = await db.aiSpeechJob.findUniqueOrThrow({ where: { id } });
            preparedWavs.set(`${voice}:${index}`, audio!);
          }
        } finally {
          await db.aiChat.delete({ where: { id: calibration.id } });
        }
      }
    }

    for (let batch = 0; batch < trials; batch += batchSize) {
      const voice = Math.floor(batch / rateLimitBatchSize) % 2 === 0 ? "en-GB" : "en-US";
      const size = Math.min(batchSize, trials - batch);
      if (batch % rateLimitBatchSize === 0) {
        // This run reuses one learner and loopback address in its disposable database.
        await db.rateLimitBucket.deleteMany({
          where: { scope: { in: ["authenticated:account", "request:ip", "chat-speech:account", "chat-speech:prepare"] } },
        });
        await db.userSettings.update({ where: { userId: fixtureUsers.learner.id }, data: { chatVoice: voice } });
      }
      const startedAt = Date.now() - 1_000;
      const chat = await db.aiChat.create({
        data: {
          userId: fixtureUsers.learner.id,
          title: "Read-aloud latency benchmark",
          messages: {
            create: Array.from({ length: size }, (_, index) => ({
              role: "ASSISTANT" as const,
              content: samples[(batch + index) % samples.length],
              createdAt: new Date(startedAt + index),
            })),
          },
        },
        include: { messages: { orderBy: { createdAt: "asc" } } },
      });

      const messages = page.locator("[data-chat-message]");
      async function openBenchmarkChat() {
        await page.goto("/chat", { waitUntil: "domcontentloaded" });
        await expect(messages).toHaveCount(size, { timeout: 30_000 });
        if (!prepared) {
          const settings = page.getByRole("button", { name: "Chat settings", exact: true });
          await settings.click();
          await page.getByRole("checkbox", {
            name: "Prepare the latest reply for faster read-aloud while chat is open",
          }).uncheck();
          await settings.click();
        }
        if (prefetched) {
          await page.waitForFunction(
            () => document.documentElement.dataset.speechOpeningCached, undefined, { timeout: 12_000 },
          );
        }
      }

      try {
        if (prepared) {
          await db.aiSpeechJob.createMany({
            data: chat.messages.map((message, index) => ({
              id: speechJobId(message.id, voice, message.content, true),
              messageId: message.id,
              voice,
              status: "READY",
              expiresAt: new Date(Date.now() + 30 * 60_000),
              audio: preparedWavs.get(`${voice}:${(batch + index) % samples.length}`)!,
            })),
          });
        }
        let restoreChat = true;
        for (let index = 0; index < size; index++) {
          const trial = batch + index;
          const observation: Trial = { trial, voice, sample: trial % samples.length };
          if (restoreChat) {
            try {
              await openBenchmarkChat();
              restoreChat = false;
            } catch {
              await record({ ...observation, error: "chat-recovery" });
              continue;
            }
          }
          const message = messages.nth(index);
          const read = message.getByRole("button", { name: "Read response aloud" });
          const stop = message.getByRole("button", { name: "Stop reading response" });
          try {
            await read.click();
            await page.waitForFunction(() => document.documentElement.dataset.speechFreshMs, undefined, { timeout: 12_000 });
            observation.freshMs = Number(await page.evaluate(() => document.documentElement.dataset.speechFreshMs));
            await page.waitForFunction(() => document.documentElement.dataset.speechCached, undefined, { timeout: 20_000 });
            observation.largestGapMs = Number(await page.evaluate(() => document.documentElement.dataset.speechGapMs ?? 0));
            if (await stop.isVisible()) await stop.click();
            await read.click();
            await page.waitForFunction(() => document.documentElement.dataset.speechReplayMs, undefined, { timeout: 8_000 });
            observation.replayMs = Number(await page.evaluate(() => document.documentElement.dataset.speechReplayMs));
            if (await stop.isVisible()) await stop.click();
          } catch {
            observation.error = observation.largestGapMs === undefined ? "fresh-or-cache" : "replay";
            restoreChat = true;
          } finally {
            await record(observation);
          }
        }
      } finally {
        await db.aiChat.delete({ where: { id: chat.id } });
      }
      if (observations.length % rateLimitBatchSize === 0 || observations.length === trials) {
        console.log(`Completed ${observations.length} / ${trials} read-aloud trials`);
      }
    }

    const summary = {
      mode, trials,
      errors: observations.filter((trial) => trial.error).length,
      fresh: stats(observations.flatMap(({ freshMs }) => freshMs === undefined ? [] : [freshMs])),
      replay: stats(observations.flatMap(({ replayMs }) => replayMs === undefined ? [] : [replayMs])),
      largestGap: stats(observations.flatMap(({ largestGapMs }) => largestGapMs === undefined ? [] : [largestGapMs])),
      byVoice: (["en-GB", "en-US"] as const).map((voice) => ({
        voice,
        fresh: stats(observations.filter((trial) => trial.voice === voice)
          .flatMap(({ freshMs }) => freshMs === undefined ? [] : [freshMs])),
      })),
    };
    console.log(JSON.stringify(summary));
    await evidence.writeFile(JSON.stringify({ summary }) + "\n");
    expect(summary.errors).toBe(0);
  } finally {
    await evidence.close();
    await db.$disconnect();
  }
});
