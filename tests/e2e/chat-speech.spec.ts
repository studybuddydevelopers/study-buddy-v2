import { PrismaClient } from "@prisma/client";
import { test, expect } from "@playwright/test";
import fixtureUsers from "./support/fixture-users.json";

const origin = "http://127.0.0.1:3200";
test("a signed-in learner hears both voices and reuses cached audio", async ({ page }, testInfo) => {
  test.setTimeout(300_000);
  const database = new PrismaClient({ datasourceUrl: process.env.E2E_DATABASE_URL });
  await database.userSettings.update({ where: { userId: fixtureUsers.learner.id }, data: { chatVoice: "jude" } });
  const chat = await database.aiChat.create({ data: { userId: fixtureUsers.learner.id, title: "Speech test", messages: { create: { role: "ASSISTANT", content: "Hello, welcome to Study Buddy. Let us work through this question together, one step at a time." } } }, include: { messages: true } });
  try {
    const login = await page.request.post("/api/v1/login", { headers: { Origin: origin }, data: { identifier: fixtureUsers.learner.email, password: fixtureUsers.learner.password } });
    expect(login.status()).toBe(200);
    await page.goto("/chat");
    await expect(page.getByText("Let us work through this question together", { exact: false })).toBeVisible();
    let count = 0;
    page.on("request", (request) => {
      if (request.url().includes("/speech") && request.method() === "POST") count++;
    });
    const read = page.getByRole("button", { name: "Read response aloud" });
    const queued = page.waitForResponse((response) => response.url().endsWith("/speech") && response.request().method() === "POST");
    const first = page.waitForResponse((response) => response.url().includes("/speech?voice=jude") && response.status() === 200, { timeout: 180_000 });
    await read.click();
    expect((await queued).status()).toBe(202);
    await expect(page.getByRole("status").filter({ hasText: "Preparing audio" })).toBeVisible();
    const firstResponse = await first;
    expect(firstResponse.status()).toBe(200);
    expect(firstResponse.headers()["content-type"]).toContain("audio/wav");
    const jude = await firstResponse.body();
    expect(jude.toString("ascii", 0, 4)).toBe("RIFF");
    await testInfo.attach("jude", { body: jude, contentType: "audio/wav" });
    const cached = await page.request.post(`/api/v1/ai/chats/${chat.id}/messages/${chat.messages[0].id}/speech`, { headers: { Origin: origin }, data: { voice: "jude" }, timeout: 10_000 });
    expect(cached.status()).toBe(200);
    expect(await cached.body()).toEqual(jude);
    await expect(page.getByRole("button", { name: "Stop reading response" })).toBeVisible();
    await page.getByRole("button", { name: "Stop reading response" }).click();
    await read.click();
    await expect(page.getByRole("button", { name: "Stop reading response" })).toBeVisible();
    expect(count).toBe(1);
    await page.getByRole("button", { name: "Chat settings", exact: true }).click();
    await page.getByLabel("Read-aloud voice").selectOption("idera");
    await expect.poll(async () => (await database.userSettings.findUnique({ where: { userId: fixtureUsers.learner.id } }))?.chatVoice).toBe("idera");
    const second = page.waitForResponse((response) => response.url().includes("/speech?voice=idera") && response.status() === 200, { timeout: 180_000 });
    await read.click();
    const secondResponse = await second;
    expect(secondResponse.status()).toBe(200);
    const idera = await secondResponse.body();
    expect(idera.toString("ascii", 0, 4)).toBe("RIFF");
    expect(idera.equals(jude)).toBe(false);
    if (!process.env.STUDY_BUDDY_VOICE_PYTHON) {
      expect(idera.readUInt32LE(46)).toBe(jude.readUInt32LE(46));
    }
    await testInfo.attach("idera", { body: idera, contentType: "audio/wav" });
    expect(count).toBe(2);
    await page.reload();
    await page.getByRole("button", { name: "Chat settings", exact: true }).click();
    await expect(page.getByLabel("Read-aloud voice")).toHaveValue("idera");
  } finally {
    await database.aiChat.delete({ where: { id: chat.id } });
    await database.$disconnect();
  }
});
