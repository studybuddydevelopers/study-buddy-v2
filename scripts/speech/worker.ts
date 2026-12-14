import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";
import { getAiAccessRestriction } from "@/lib/ai-access";
import {
  SPEECH_CACHE_LIFETIME_MS,
  speechJobId,
  speechText,
} from "@/lib/ai/speech/jobs";
import { isSpeechVoice, SPEECH_VOICE_IDS } from "@/lib/ai/speech/voices";
import { prisma } from "@/lib/prisma";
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
    RETURNING job.id, job."messageId", job.voice, job."expiresAt", job."leaseToken"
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
}

async function currentSpeechText(job: Claim) {
  const message = await prisma.aiChatMessage.findFirst({
    where: {
      id: job.messageId,
      role: "ASSISTANT",
      status: "COMPLETED",
      chat: { deletedAt: null, user: { accountStatus: "ACTIVE", aiAccessAuthorized: true } },
    },
    select: {
      content: true,
      chat: { select: { user: { select: {
        aiAccessAuthorized: true,
        profile: { select: { dateOfBirth: true } },
        passwordResetSecurityState: { select: { lockedAt: true, recoveryCompletedAt: true } },
      } } } },
    },
  });
  if (!message || !isSpeechVoice(job.voice)) return null;
  const user = message.chat.user;
  if (getAiAccessRestriction(user.profile?.dateOfBirth, user.aiAccessAuthorized)) return null;
  const state = user.passwordResetSecurityState;
  if (state?.lockedAt && (!state.recoveryCompletedAt || state.recoveryCompletedAt < state.lockedAt)) return null;
  const text = speechText(message.content);
  if (!text || speechJobId(job.messageId, job.voice, text) !== job.id) return null;
  return { text, voice: job.voice };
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

async function run() {
  const renderer = createSpeechRenderer();
  const shutdown = new AbortController();
  process.once("SIGTERM", () => shutdown.abort());
  process.once("SIGINT", () => shutdown.abort());
  await prisma.$connect();
  await cleanupJobs();
  console.log("Speech worker ready");

  let nextCleanup = Date.now() + CLEANUP_MS;
  try {
    while (!shutdown.signal.aborted) {
      if (Date.now() >= nextCleanup) {
        await cleanupJobs();
        nextCleanup = Date.now() + CLEANUP_MS;
      }
      const job = await claimJob();
      if (!job) {
        await delay(1_000, undefined, { signal: shutdown.signal }).catch(() => {});
        continue;
      }

      const work = new AbortController();
      const heartbeat = new AbortController();
      const renew = keepLease(job, heartbeat, work);
      const abort = () => work.abort();
      const timeout = setTimeout(abort, Math.max(1, job.expiresAt.getTime() - Date.now()));
      shutdown.signal.addEventListener("abort", abort, { once: true });
      if (shutdown.signal.aborted) abort();
      try {
        const input = await currentSpeechText(job);
        if (!input) throw new Error("Speech request no longer eligible");
        const audio = await renderer.render(input.text, input.voice, work.signal);
        work.signal.throwIfAborted();
        if (!await currentSpeechText(job)) throw new Error("Speech request no longer eligible");
        work.signal.throwIfAborted();
        await prisma.aiSpeechJob.updateMany({
          where: activeClaim(job),
          data: {
            status: "READY",
            audio,
            expiresAt: new Date(Date.now() + SPEECH_CACHE_LIFETIME_MS),
            leaseToken: null,
            leaseUntil: null,
          },
        });
      } catch {
        if (!shutdown.signal.aborted && !work.signal.aborted) {
          await prisma.aiSpeechJob.updateMany({
            where: activeClaim(job),
            data: { status: "FAILED", leaseToken: null, leaseUntil: null },
          });
          console.warn("Speech generation failed");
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
