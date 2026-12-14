import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";

export type SpeechVoice = "jude" | "idera";
export const SPEECH_POLL_SECONDS = 5;
export const SPEECH_JOB_LIFETIME_MS = 10 * 60_000;
export const SPEECH_CACHE_LIFETIME_MS = 30 * 60_000;
export const SPEECH_MAX_AUDIO_BYTES = 32 * 1024 * 1024;
const MAX_ACTIVE_SPEECH_JOBS = 2;

export function isSpeechVoice(value: unknown): value is SpeechVoice {
  return value === "jude" || value === "idera";
}

export function speechText(markdown: string) {
  return markdown
    .replace(/!\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/```[^\n]*\n?/g, " ")
    .replace(/\[\^?\d+\]/g, " ")
    .replace(/[#*_`~>|]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function speechJobId(messageId: string, voice: SpeechVoice, text: string) {
  return createHash("sha256")
    .update(JSON.stringify(["v1", messageId, voice, text]))
    .digest("hex");
}

const publicJobFields = { status: true, expiresAt: true, audio: true } as const;

export function readSpeechJob(id: string) {
  return prisma.aiSpeechJob.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: publicJobFields,
  });
}

export async function enqueueSpeechJob(input: { id: string; messageId: string; voice: SpeechVoice }) {
  return prisma.$transaction(async (tx) => {
    // Serialize admission, including retries of the same reply, across web replicas.
    await tx.$queryRaw`SELECT 1 FROM pg_advisory_xact_lock(hashtext('study-buddy-speech-admission'))`;
    const now = new Date();
    const existing = await tx.aiSpeechJob.findUnique({
      where: { id: input.id },
      select: publicJobFields,
    });
    if (existing && existing.expiresAt > now && existing.status !== "FAILED") {
      return existing;
    }

    const active = await tx.aiSpeechJob.count({
      where: { expiresAt: { gt: now }, status: { in: ["QUEUED", "RUNNING"] } },
    });
    if (active >= MAX_ACTIVE_SPEECH_JOBS) return null;

    const expiresAt = new Date(now.getTime() + SPEECH_JOB_LIFETIME_MS);
    return tx.aiSpeechJob.upsert({
      where: { id: input.id },
      create: { ...input, expiresAt },
      update: {
        status: "QUEUED",
        attempts: 0,
        createdAt: now,
        expiresAt,
        leaseToken: null,
        leaseUntil: null,
        audio: null,
      },
      select: publicJobFields,
    });
  });
}
