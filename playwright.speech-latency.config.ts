import { defineConfig } from "@playwright/test";
import builtApp from "./playwright.e2e.config";

if (!process.env.STUDY_BUDDY_VOICE_PYTHON || !process.env.STUDY_BUDDY_VOICE_DIR) {
  throw new Error("Supply the real Kokoro runtime and model assets for this benchmark.");
}

export default defineConfig({
  ...builtApp,
  testDir: "./scripts/speech",
  testMatch: "latency.spec.ts",
  timeout: 90 * 60_000,
  outputDir: "output/speech-latency/playwright",
  reporter: [["list"]],
  use: {
    ...builtApp.use,
    trace: "off",
    video: "off",
  },
});
