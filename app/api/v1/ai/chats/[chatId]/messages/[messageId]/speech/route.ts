import { NextResponse } from "next/server";
import { requireAiUser } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { enforceRateLimitRules } from "@/lib/security/rate-limit";
import { generateSpeech, speechText } from "@/lib/ai/speech/generate";
import { parseJsonObjectRequest } from "@/lib/security/request-body";

export const runtime = "nodejs";
export const maxDuration = 600;
type Context = { params: Promise<{ chatId: string; messageId: string }> };

export async function POST(request: Request, context: Context) {
  const auth = await requireAiUser();
  if ("errorResponse" in auth) return auth.errorResponse;
  if (process.env.STUDY_BUDDY_CHAT_SPEECH_ENABLED !== "true") {
    return NextResponse.json(
      { error: "Read-aloud is unavailable." },
      { status: 503, headers: { "Cache-Control": "no-store" } },
    );
  }
  const { chatId, messageId } = await context.params;
  const parsed = await parseJsonObjectRequest(request, 1024);
  if (!parsed.ok) return parsed.response;
  const body = parsed.data;
  if (body.voice !== "jude" && body.voice !== "idera") {
    return NextResponse.json({ error: "Invalid voice." }, { status: 400 });
  }
  const message = await prisma.aiChatMessage.findFirst({
    where: { id: messageId, chatId, role: "ASSISTANT", status: "COMPLETED", chat: { userId: auth.dbUser.id, deletedAt: null } },
    select: { content: true },
  });
  if (!message) return NextResponse.json({ error: "Message not found." }, { status: 404 });
  const text = speechText(message.content);
  if (!text) return NextResponse.json({ error: "There is no text to read aloud." }, { status: 400 });
  if (text.length > 4000) return NextResponse.json({ error: "This response is too long to read aloud (4,000 character limit)." }, { status: 400 });
  const limited = await enforceRateLimitRules([{ scope: "chat-speech:account", identifier: auth.dbUser.id, limit: 40, windowMs: 60 * 60_000 }]);
  if (limited) return limited;
  try {
    const audio = await generateSpeech(auth.dbUser.id, messageId, text, body.voice);
    return new Response(new Uint8Array(audio), { headers: { "Content-Type": "audio/wav", "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" } });
  } catch {
    return NextResponse.json({ error: "Speech is unavailable right now. Please try again." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
