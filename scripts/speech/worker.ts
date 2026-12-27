import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { getAiAccessRestriction } from "@/lib/ai-access";
import {
  readPreparedSpeechOpening,
  SPEECH_CACHE_LIFETIME_MS,
  speechJobId,
  speechText,
} from "@/lib/ai/speech/jobs";
import { DEFAULT_SPEECH_VOICE, isSpeechVoice, SPEECH_VOICE_IDS } from "@/lib/ai/speech/voices";
import { prisma } from "@/lib/prisma";
import { queueWaitMs } from "@/lib/ai/speech/polling";
import { speechPhrases } from "@/lib/ai/speech/phrases";
import { SPEECH_MAX_AUDIO_BYTES, SPEECH_WAV_HEADER_SIZE, speechWavHeader } from "@/lib/ai/speech/pcm";
import { createSpeechRenderer } from "./renderer";

const LEASE_MS = 45_000;
const HEARTBEAT_MS = 15_000;
const MAX_ATTEMPTS = 2;
const CLEANUP_MS = 60_000;

type Claim = {
  id: string;
  messageId: string;
  voice: string;
  expiresAt: Date;
  leaseToken: string;
  attempts: number;
  hasChunks: boolean;
};

async function claimJob() {
  const leaseToken = randomUUID();
  const jobs = await prisma.$queryRaw<Claim[]>`
    WITH next_job AS (
      SELECT id
      FROM "AiSpeechJob"
      WHERE "expiresAt" > CURRENT_TIMESTAMP
        AND voice IN (${Prisma.join(SPEECH_VOICE_IDS)})
        AND attempts < ${MAX_ATTEMPTS}
        AND (status = 'QUEUED' OR (status = 'RUNNING' AND "leaseUntil" <= CURRENT_TIMESTAMP))
      ORDER BY "createdAt", id
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    )
    UPDATE "AiSpeechJob" AS job
    SET status = 'RUNNING',
        attempts = job.attempts + 1,
        "leaseToken" = ${leaseToken}::uuid,
        "leaseUntil" = CURRENT_TIMESTAMP + (${LEASE_MS} * interval '1 millisecond')
    FROM next_job
    WHERE job.id = next_job.id
    RETURNING job.id, job."messageId", job.voice, job."expiresAt", job."leaseToken", job.attempts,
      EXISTS(SELECT 1 FROM "AiSpeechChunk" WHERE "jobId" = job.id) AS "hasChunks"
  `;
  return jobs[0];
}

function activeClaim(job: Claim) {
  const now = new Date();
  return {
    id: job.id,
    status: "RUNNING" as const,
    leaseToken: job.leaseToken,
    leaseUntil: { gt: now },
    expiresAt: { gt: now },
  };
}

async function cleanupJobs() {
  const now = new Date();
  await prisma.aiSpeechJob.deleteMany({ where: { expiresAt: { lte: now } } });
  await prisma.aiSpeechJob.updateMany({
    where: { status: "RUNNING", attempts: { gte: MAX_ATTEMPTS }, leaseUntil: { lte: now } },
    data: { status: "FAILED", leaseToken: null, leaseUntil: null },
  });
  await prisma.aiSpeechChunk.deleteMany({ where: { job: { status: "FAILED" } } });
}

function eligibleMessage(messageId: string) {
  return Prisma.sql`
    SELECT m.content, m."updatedAt", p."dateOfBirth"
    FROM "AiChatMessage" AS m
    JOIN "AiChat" AS c ON c.id = m."chatId"
    JOIN "User" AS u ON u.id = c."userId"
    JOIN "UserProfile" AS p ON p."userId" = u.id
    LEFT JOIN "PasswordResetSecurityState" AS s ON s."userId" = u.id
    WHERE m.id = ${messageId} AND m.role = 'ASSISTANT' AND m.status = 'COMPLETED'
      AND c."deletedAt" IS NULL AND u."accountStatus" = 'ACTIVE' AND u."aiAccessAuthorized"
      AND (s."lockedAt" IS NULL OR s."recoveryCompletedAt" >= s."lockedAt")
  `;
}

async function currentSpeechText(job: Claim) {
  const [message] = await prisma.$queryRaw<{
    content: string;
    updatedAt: Date;
    dateOfBirth: Date | null;
  }[]>(eligibleMessage(job.messageId));
  if (!message?.dateOfBirth || !isSpeechVoice(job.voice) || getAiAccessRestriction(message.dateOfBirth, true)) return null;
  const text = speechText(message.content);
  if (!text) return null;
  const openingId = speechJobId(job.messageId, job.voice, text, true);
  const openingOnly = openingId === job.id;
  if (!openingOnly && speechJobId(job.messageId, job.voice, text) !== job.id) return null;
  return { text, voice: job.voice, openingId, openingOnly, updatedAt: message.updatedAt, dateOfBirth: message.dateOfBirth };
}

async function publishPhrase(
  job: Claim,
  source: NonNullable<Awaited<ReturnType<typeof currentSpeechText>>>,
  offset: number,
  pcm: Buffer,
) {
  // One statement validates the source and updates the lease before inserting audio.
  const inserted = await prisma.$executeRaw`
    WITH renewed AS (
      UPDATE "AiSpeechJob" AS j
      SET "leaseUntil" = CURRENT_TIMESTAMP + (${LEASE_MS} * interval '1 millisecond')
      WHERE j.id = ${job.id} AND j.status = 'RUNNING' AND j."leaseToken" = ${job.leaseToken}::uuid
        AND j."leaseUntil" > CURRENT_TIMESTAMP AND j."expiresAt" > CURRENT_TIMESTAMP
        AND EXISTS (
          SELECT 1 FROM (${eligibleMessage(job.messageId)}) AS src
          WHERE src."updatedAt" = ${source.updatedAt} AND src."dateOfBirth" = ${source.dateOfBirth}
        )
      RETURNING j.id
    )
    INSERT INTO "AiSpeechChunk" ("jobId", "offset", pcm)
    SELECT id, ${offset}::integer, ${pcm} FROM renewed
  `;
  if (inserted !== 1) throw new Error("Speech claim or source no longer eligible");
}

async function keepLease(job: Claim, heartbeat: AbortController, work: AbortController) {
  while (!heartbeat.signal.aborted) {
    try {
      await delay(HEARTBEAT_MS, undefined, { signal: heartbeat.signal });
      const lease = await prisma.aiSpeechJob.updateMany({
        where: activeClaim(job),
        data: { leaseUntil: new Date(Date.now() + LEASE_MS) },
      });
      if (lease.count === 1) continue;
    } catch {
      if (heartbeat.signal.aborted) return;
    }
    work.abort();
    return;
  }
}

async function generateJob(job: Claim, renderer: ReturnType<typeof createSpeechRenderer>, signal: AbortSignal) {
  const input = await currentSpeechText(job);
  if (!input) throw new Error("Speech request no longer eligible");

  const phrases = speechPhrases(input.text);
  if (input.openingOnly) phrases.splice(1);
  const chunks = job.hasChunks ? await prisma.aiSpeechChunk.findMany({
    where: { jobId: job.id }, orderBy: { offset: "asc" }, select: { pcm: true },
  }) : [];
  const pcmParts = chunks.map(({ pcm }) => pcm);
  let pcmBytes = pcmParts.reduce((total, pcm) => total + pcm.byteLength, 0);
  if (!input.openingOnly && !pcmBytes) {
    // Playback may have been requested while the opening was still rendering.
    const opening = await readPreparedSpeechOpening(input.openingId);
    if (opening?.byteLength) {
      signal.throwIfAborted();
      await publishPhrase(job, input, 0, opening);
      pcmParts.push(opening);
      pcmBytes = opening.byteLength;
    }
  }

  for (const phrase of phrases.slice(pcmParts.length)) {
    const wave = await renderer.render(phrase, input.voice, signal);
    const pcm = wave.subarray(SPEECH_WAV_HEADER_SIZE);
    const expectedHeader = speechWavHeader(pcm.byteLength);
    if (!wave.subarray(0, SPEECH_WAV_HEADER_SIZE).equals(expectedHeader) || !pcm.byteLength || pcm.byteLength % 2 !== 0) {
      throw new Error("Speech returned invalid PCM");
    }
    if (pcmBytes + pcm.byteLength + SPEECH_WAV_HEADER_SIZE > SPEECH_MAX_AUDIO_BYTES) {
      throw new Error("Speech reply exceeds the audio limit");
    }
    signal.throwIfAborted();
    await publishPhrase(job, input, pcmBytes, pcm);

    pcmParts.push(pcm);
    pcmBytes += pcm.byteLength;
  }

  signal.throwIfAborted();
  if (!pcmBytes || !await currentSpeechText(job)) throw new Error("Speech request no longer eligible");
  signal.throwIfAborted();

  const audio = Buffer.concat([speechWavHeader(pcmBytes), ...pcmParts], pcmBytes + SPEECH_WAV_HEADER_SIZE);
  await prisma.$transaction(async (tx) => {
    const ready = await tx.aiSpeechJob.updateMany({
      where: activeClaim(job),
      data: {
        status: "READY",
        audio,
        expiresAt: new Date(Date.now() + SPEECH_CACHE_LIFETIME_MS),
        leaseToken: null,
        leaseUntil: null,
      },
    });
    // A reader sees either the in-progress phrases or the complete WAV.
    if (ready.count === 1) await tx.aiSpeechChunk.deleteMany({ where: { jobId: job.id } });
  });
}

function generationFailureReason(error: unknown) {
  if (error instanceof Prisma.PrismaClientKnownRequestError) return error.code;
  if (!(error instanceof Error)) return "unknown";
  switch (error.message) {
    case "Speech process exited":
      return "renderer_exited";
    case "Speech generation failed":
      return "renderer_rejected";
    case "Speech returned invalid PCM":
    case "Invalid speech output size":
    case "Invalid speech output format":
      return "invalid_audio";
    case "Speech reply exceeds the audio limit":
      return "audio_too_large";
    case "Speech request no longer eligible":
    case "Speech claim or source no longer eligible":
      return "claim_or_source_expired";
    default:
      return "unknown";
  }
}

async function run() {
  const renderer = createSpeechRenderer();
  const shutdown = new AbortController();
  process.once("SIGTERM", () => shutdown.abort());
  process.once("SIGINT", () => shutdown.abort());
  try {
    await prisma.$connect();
    await cleanupJobs();
    const warmup = new AbortController();
    const abortWarmup = () => warmup.abort();
    const warmupTimeout = setTimeout(abortWarmup, 30_000);
    shutdown.signal.addEventListener("abort", abortWarmup, { once: true });
    if (shutdown.signal.aborted) abortWarmup();
    try {
      await renderer.render("Ready to read.", DEFAULT_SPEECH_VOICE, warmup.signal);
    } finally {
      clearTimeout(warmupTimeout);
      shutdown.signal.removeEventListener("abort", abortWarmup);
    }
    console.log("Speech worker ready");
    let emptyClaims = 0;
    let nextCleanup = Date.now() + CLEANUP_MS;
    while (!shutdown.signal.aborted) {
      if (Date.now() >= nextCleanup) {
        await cleanupJobs();
        nextCleanup = Date.now() + CLEANUP_MS;
      }
      const job = await claimJob();
      if (!job) {
        await delay(queueWaitMs(++emptyClaims), undefined, { signal: shutdown.signal }).catch(() => {});
        continue;
      }

      emptyClaims = 0;
      const work = new AbortController();
      const heartbeat = new AbortController();
      const renew = keepLease(job, heartbeat, work);
      const abort = () => work.abort();
      const timeout = setTimeout(abort, Math.max(1, job.expiresAt.getTime() - Date.now()));
      shutdown.signal.addEventListener("abort", abort, { once: true });
      if (shutdown.signal.aborted) abort();
      try {
        await generateJob(job, renderer, work.signal);
      } catch (error) {
        if (!shutdown.signal.aborted && !work.signal.aborted) {
          const reason = generationFailureReason(error);
          const canRetry = job.attempts < MAX_ATTEMPTS &&
            (reason === "renderer_exited" || reason === "renderer_rejected");
          await prisma.aiSpeechJob.updateMany({
            where: activeClaim(job),
            // Keep the already published phrases available during the retry.
            data: canRetry
              ? { leaseUntil: new Date(0) }
              : { status: "FAILED", leaseToken: null, leaseUntil: null },
          });
          console.warn(canRetry ? "Retrying speech generation" : "Speech generation failed", { reason });
        }
      } finally {
        clearTimeout(timeout);
        shutdown.signal.removeEventListener("abort", abort);
        heartbeat.abort();
        await renew;
      }
    }
  } finally {
    renderer.stop();
    await prisma.$disconnect();
  }
}

run().catch(async () => {
  console.error("Speech worker stopped unexpectedly");
  await prisma.$disconnect().catch(() => {});
  process.exitCode = 1;
});
