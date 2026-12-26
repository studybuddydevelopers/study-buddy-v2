import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { SPEECH_WAV_HEADER_SIZE } from "./pcm";
import { SPEECH_VOICE_IDS, type SpeechVoice } from "./voices";

export const SPEECH_POLL_SECONDS = 2;
export const SPEECH_JOB_LIFETIME_MS = 10 * 60_000;
export const SPEECH_CACHE_LIFETIME_MS = 30 * 60_000;
const MAX_ACTIVE_SPEECH_JOBS = 2;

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

export function speechJobId(messageId: string, voice: SpeechVoice, text: string, opening = false) {
  return createHash("sha256")
    .update(JSON.stringify([opening ? "kokoro-v1.0-opening" : "kokoro-v1.0-phrases", messageId, voice, text]))
    .digest("hex");
}

const publicJobFields = { status: true, createdAt: true, expiresAt: true, audio: true } as const;

export function readSpeechJob(id: string) {
  return prisma.aiSpeechJob.findFirst({
    where: { id, expiresAt: { gt: new Date() } },
    select: publicJobFields,
  });
}

export async function readPreparedSpeechOpening(id: string) {
  const ready = await prisma.aiSpeechJob.findFirst({
    where: { id, status: "READY", expiresAt: { gt: new Date() } },
    select: { audio: true },
  });
  return ready?.audio?.subarray(SPEECH_WAV_HEADER_SIZE);
}

export async function enqueueSpeechJob(
  input: { id: string; messageId: string; voice: SpeechVoice },
  options: { whenIdle?: boolean; openingId?: string } = {},
) {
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
      where: { voice: { in: SPEECH_VOICE_IDS }, expiresAt: { gt: now }, status: { in: ["QUEUED", "RUNNING"] } },
    });
    if (active >= (options.whenIdle ? 1 : MAX_ACTIVE_SPEECH_JOBS)) return null;

    if (existing) await tx.aiSpeechChunk.deleteMany({ where: { jobId: input.id } });
    const expiresAt = new Date(now.getTime() + SPEECH_JOB_LIFETIME_MS);
    const job = await tx.aiSpeechJob.upsert({
      where: { id: input.id },
      create: { ...input, createdAt: now, expiresAt },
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
    if (options.openingId) {
      const ready = await tx.aiSpeechJob.findFirst({
        where: {
          id: options.openingId, messageId: input.messageId, voice: input.voice,
          status: "READY", expiresAt: { gt: now },
        },
        select: { audio: true },
      });
      const pcm = ready?.audio?.subarray(SPEECH_WAV_HEADER_SIZE);
      if (pcm?.byteLength) {
        await tx.aiSpeechChunk.create({ data: { jobId: input.id, offset: 0, pcm } });
      }
    }
    return job;
  });
}
