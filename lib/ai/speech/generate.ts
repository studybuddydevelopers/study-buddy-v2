import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export type SpeechVoice = "jude" | "idera";
const MAX_CACHE_BYTES = 32 * 1024 * 1024;
const cache = new Map<string, Buffer>();
const pending = new Map<string, Promise<Buffer>>();
let queue: Promise<unknown> = Promise.resolve();
let cacheSize = 0;

export function speechText(markdown: string): string {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/\[\^?\d+\]/g, " ")
    .replace(/[#*_`~>|]/g, " ")
    .replace(/\s+/g, " ").trim();
}

async function runGenerator(text: string, voice: SpeechVoice): Promise<Buffer> {
  const voiceDir = process.env.STUDY_BUDDY_VOICE_DIR || path.join(process.cwd(), "output/nigerian-voices");
  const python = process.env.STUDY_BUDDY_VOICE_PYTHON || path.join(voiceDir, ".yarn-venv/bin/python");
  const output = path.join(tmpdir(), `study-buddy-speech-${randomUUID()}.wav`);
  try {
    await new Promise<void>((resolve, reject) => {
      const child = spawn(python, [path.join(process.cwd(), "scripts/speech/generate.py")], {
        cwd: tmpdir(), stdio: ["pipe", "ignore", "pipe"], env: process.env,
      });
      let stderr = "";
      child.stderr.on("data", (part: Buffer) => { stderr = (stderr + part.toString()).slice(-2000); });
      child.on("error", reject);
      const timeout = setTimeout(() => { child.kill("SIGKILL"); reject(new Error("Speech generation timed out")); }, 600_000);
      child.on("close", (code) => { clearTimeout(timeout); if (code === 0) resolve(); else reject(new Error(`Speech generation failed (${code}): ${stderr}`)); });
      child.stdin.on("error", () => {});
      child.stdin.end(JSON.stringify({ text, voice, output }));
    });
    return await readFile(output);
  } finally {
    await rm(output, { force: true });
  }
}

export async function generateSpeech(userId: string, messageId: string, text: string, voice: SpeechVoice): Promise<Buffer> {
  const key = createHash("sha256").update(JSON.stringify(["v1", userId, messageId, text, voice])).digest("hex");
  const hit = cache.get(key);
  if (hit) { cache.delete(key); cache.set(key, hit); return hit; }
  const existing = pending.get(key);
  if (existing) return existing;
  const job = queue.catch(() => {}).then(() => runGenerator(text, voice));
  queue = job;
  pending.set(key, job);
  try {
    const audio = await job;
    if (audio.length <= MAX_CACHE_BYTES) {
      while (cacheSize + audio.length > MAX_CACHE_BYTES) {
        const oldest = cache.keys().next().value as string | undefined;
        if (!oldest) break;
        cacheSize -= cache.get(oldest)!.length;
        cache.delete(oldest);
      }
      cache.set(key, audio);
      cacheSize += audio.length;
    }
    return audio;
  } finally { pending.delete(key); }
}
