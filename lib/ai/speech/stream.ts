import { setTimeout as delay } from "node:timers/promises";
import { getAiAccessRestriction } from "@/lib/ai-access";
import { frameWaitMs } from "./polling";
import { prisma } from "@/lib/prisma";
import {
  SPEECH_EVENT_STREAM_TYPE,
  SPEECH_FRAME_LIMIT,
  SPEECH_STREAM_DONE,
  SPEECH_STREAM_FAILED,
  SPEECH_STREAM_IDLE,
  SPEECH_STREAM_TYPE,
  SPEECH_WAV_HEADER_SIZE,
  speechFrame,
} from "./pcm";

type SpeechStreamInput = {
  id: string;
  userId: string;
  createdAt: Date;
  messageUpdatedAt: Date;
  expiresAt: Date;
};

const readers = new Set<string>();
const MAX_READERS = 8;

async function nextAudio(input: SpeechStreamInput, offset: number) {
  const frameLimit = offset === 0 ? 12 * 1024 : SPEECH_FRAME_LIMIT;
  const [row] = await prisma.$queryRaw<{
    status: string;
    pcm: Uint8Array | null;
    dateOfBirth: Date | null;
  }[]>`
    SELECT j.status, p."dateOfBirth",
      CASE WHEN j.status = 'READY' THEN
        substring(j.audio FROM ${offset + SPEECH_WAV_HEADER_SIZE + 1}::integer FOR ${frameLimit}::integer)
      ELSE
        substring(part.pcm FROM (${offset + 1}::integer - part."offset") FOR ${frameLimit}::integer)
      END AS pcm
    FROM "AiSpeechJob" AS j
    JOIN "AiChatMessage" AS m ON m.id = j."messageId"
    JOIN "AiChat" AS c ON c.id = m."chatId"
    JOIN "User" AS u ON u.id = c."userId"
    JOIN "UserProfile" AS p ON p."userId" = u.id
    LEFT JOIN "PasswordResetSecurityState" AS s ON s."userId" = u.id
    LEFT JOIN LATERAL (
      SELECT "offset", pcm FROM "AiSpeechChunk"
      WHERE "jobId" = j.id AND "offset" <= ${offset}::integer
      ORDER BY "offset" DESC LIMIT 1
    ) AS part ON j.status IN ('QUEUED', 'RUNNING')
    WHERE j.id = ${input.id} AND j."createdAt" = ${input.createdAt}
      AND j."expiresAt" > CURRENT_TIMESTAMP AND j.status <> 'FAILED'
      AND m."updatedAt" = ${input.messageUpdatedAt} AND m.status = 'COMPLETED' AND m.role = 'ASSISTANT'
      AND c."deletedAt" IS NULL AND u.id = ${input.userId}
      AND u."accountStatus" = 'ACTIVE' AND u."aiAccessAuthorized"
      AND (s."lockedAt" IS NULL OR s."recoveryCompletedAt" >= s."lockedAt")
  `;
  return row && !getAiAccessRestriction(row.dateOfBirth, true) ? row : undefined;
}

export function streamSpeech(input: SpeechStreamInput, requestSignal: AbortSignal, eventStream = false) {
  if (requestSignal.aborted || readers.has(input.userId) || readers.size >= MAX_READERS) return null;
  readers.add(input.userId);
  const connection = new AbortController();
  const signal = connection.signal;
  let offset = 0;
  let emptyReads = 0;
  let lastFrame = Date.now();
  const encoder = new TextEncoder();

  function frame(value: Uint8Array | number) {
    const bytes = speechFrame(value);
    if (!eventStream) return bytes;
    const encoded = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength).toString("base64");
    return encoder.encode(`data: ${encoded}\n\n`);
  }

  function stop() {
    if (signal.aborted) return;
    connection.abort();
    readers.delete(input.userId);
    requestSignal.removeEventListener("abort", stop);
  }

  requestSignal.addEventListener("abort", stop, { once: true });
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      controller.enqueue(frame(SPEECH_STREAM_IDLE));
    },
    async pull(controller) {
      function finish(marker: number) {
        controller.enqueue(frame(marker));
        controller.close();
        stop();
      }

      try {
        while (!signal.aborted) {
          if (Date.now() >= input.expiresAt.getTime()) {
            finish(SPEECH_STREAM_FAILED);
            return;
          }
          const audio = await nextAudio(input, offset);
          if (signal.aborted) return;
          if (!audio) {
            finish(SPEECH_STREAM_FAILED);
            return;
          }
          if (audio.pcm?.byteLength) {
            offset += audio.pcm.byteLength;
            lastFrame = Date.now();
            controller.enqueue(frame(audio.pcm));
            return;
          }
          if (audio.status === "READY") {
            finish(offset ? SPEECH_STREAM_DONE : SPEECH_STREAM_FAILED);
            return;
          }
          if (Date.now() - lastFrame >= 10_000) {
            lastFrame = Date.now();
            controller.enqueue(frame(SPEECH_STREAM_IDLE));
            return;
          }
          await delay(frameWaitMs(offset > 0, ++emptyReads), undefined, { signal });
        }
      } catch {
        if (!signal.aborted) finish(SPEECH_STREAM_FAILED);
      }
    },
    cancel: stop,
  });

  return new Response(stream, {
    headers: {
      "Content-Type": eventStream ? SPEECH_EVENT_STREAM_TYPE : SPEECH_STREAM_TYPE,
      "Cache-Control": "private, no-store, no-transform",
      "X-Content-Type-Options": "nosniff",
      "Vary": "Accept",
    },
  });
}
