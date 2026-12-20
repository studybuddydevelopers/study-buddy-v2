import { NextResponse } from "next/server";
import { requireAiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enforceRateLimitRules } from "@/lib/security/rate-limit";
import { parseJsonObjectRequest } from "@/lib/security/request-body";
import {
  enqueueSpeechJob,
  readSpeechJob,
  SPEECH_POLL_SECONDS,
  speechJobId,
  speechText,
} from "@/lib/ai/speech/jobs";
import { SPEECH_EVENT_STREAM_TYPE, SPEECH_PREPARED_MAX_BYTES, SPEECH_STREAM_TYPE } from "@/lib/ai/speech/pcm";
import { streamSpeech } from "@/lib/ai/speech/stream";
import { parseSpeechVoice, type SpeechVoice } from "@/lib/ai/speech/voices";

export const runtime = "nodejs";
type Context = { params: Promise<{ chatId: string; messageId: string }> };
type SpeechRequest =
  | { response: Response }
  | { input: { id: string; userId: string; messageId: string; voice: SpeechVoice; messageUpdatedAt: Date; openingId?: string; prepare: boolean } };
const privateHeaders = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };

function speechError(error: string, status: number) {
  return NextResponse.json({ error }, { status, headers: privateHeaders });
}

async function readRequest(request: Request, context: Context, enqueue: boolean): Promise<SpeechRequest> {
  const auth = await requireAiUser();
  if ("errorResponse" in auth) return { response: auth.errorResponse ?? speechError("Unauthorized", 401) };
  if (process.env.STUDY_BUDDY_CHAT_SPEECH_ENABLED !== "true") {
    return { response: speechError("Read-aloud is unavailable.", 503) };
  }

  let requestedVoice: unknown;
  let prepare = false;
  let reuseOpening = false;
  if (enqueue) {
    const parsed = await parseJsonObjectRequest(request, 1024);
    if (!parsed.ok) return { response: parsed.response };
    requestedVoice = parsed.data.voice;
    prepare = parsed.data.prepareOpening === true;
    reuseOpening = parsed.data.reuseOpening === true;
  } else {
    const params = new URL(request.url).searchParams;
    requestedVoice = params.get("voice");
    prepare = params.get("opening") === "true";
  }
  const voice = parseSpeechVoice(requestedVoice);
  if (!voice) return { response: speechError("Invalid voice.", 400) };

  const { chatId, messageId } = await context.params;
  const message = await prisma.aiChatMessage.findFirst({
    where: {
      id: messageId, chatId, role: "ASSISTANT", status: "COMPLETED",
      chat: { userId: auth.dbUser.id, deletedAt: null },
    },
    select: { content: true, updatedAt: true },
  });
  if (!message) return { response: speechError("Message not found.", 404) };
  const text = speechText(message.content);
  if (!text) return { response: speechError("There is no text to read aloud.", 400) };
  if (text.length > 4000) return { response: speechError("This response is too long to read aloud (4,000 character limit).", 400) };
  return {
    input: {
      id: speechJobId(messageId, voice, text, prepare), userId: auth.dbUser.id, messageId, voice,
      messageUpdatedAt: message.updatedAt, prepare,
      openingId: reuseOpening && !prepare ? speechJobId(messageId, voice, text, true) : undefined,
    },
  };
}

function jobResponse(job: { status: string; audio: Uint8Array | null } | null) {
  if (!job) return speechError("This audio request expired. Try reading the response again.", 410);
  if (job.status === "READY" && job.audio) {
    return new Response(new Uint8Array(job.audio), {
      headers: { ...privateHeaders, "Content-Type": "audio/wav" },
    });
  }
  if (job.status === "FAILED") {
    return speechError("Speech is unavailable right now. Please try again.", 503);
  }
  return NextResponse.json({ status: "preparing" }, {
    status: 202,
    headers: { ...privateHeaders, "Retry-After": String(SPEECH_POLL_SECONDS) },
  });
}

export async function POST(request: Request, context: Context) {
  const result = await readRequest(request, context, true);
  if ("response" in result) return result.response;
  const { userId, id, messageId, voice, messageUpdatedAt, prepare, openingId } = result.input;
  const limited = await enforceRateLimitRules([
    {
      scope: prepare ? "chat-speech:prepare" : "chat-speech:account",
      identifier: userId, limit: prepare ? 20 : 40, windowMs: 60 * 60_000,
    },
  ]);
  if (limited) return limited;
  const job = await enqueueSpeechJob({ id, messageId, voice }, { whenIdle: prepare, openingId });
  if (prepare) return new Response(null, { status: 204, headers: privateHeaders });
  if (!job) return speechError("Read-aloud is busy. Please try again shortly.", 503);
  const accept = request.headers.get("accept");
  if (job.status !== "READY" && (accept === SPEECH_EVENT_STREAM_TYPE || accept === SPEECH_STREAM_TYPE)) {
    const stream = streamSpeech(
      { id, userId, messageUpdatedAt, createdAt: job.createdAt, expiresAt: job.expiresAt },
      request.signal,
      accept === SPEECH_EVENT_STREAM_TYPE,
    );
    if (stream) return stream;
  }
  return jobResponse(job);
}

export async function GET(request: Request, context: Context) {
  const result = await readRequest(request, context, false);
  if ("response" in result) return result.response;
  const job = await readSpeechJob(result.input.id);
  if (result.input.prepare && (job?.audio?.byteLength ?? 0) > SPEECH_PREPARED_MAX_BYTES) {
    return new Response(null, { status: 204, headers: privateHeaders });
  }
  return jobResponse(job);
}
