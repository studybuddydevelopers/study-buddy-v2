import { NextResponse } from "next/server";
import { z } from "zod";
import { hashGuardianAuthorizationToken } from "@/lib/guardian-authorization";
import { GuardianWithdrawalConflict } from "@/lib/guardian-withdrawal";
import { decideGuardianFollowUp, getGuardianFollowUpDetails } from "@/lib/guardian-withdrawal-follow-up";
import { securityFingerprint } from "@/lib/security/audit-log";
import { enforceRateLimitRules, getClientIp } from "@/lib/security/rate-limit";
import { parseJsonObjectRequest, REQUEST_LIMITS } from "@/lib/security/request-body";

const token = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const body = z.discriminatedUnion("step", [
  z.object({ step: z.literal("review"), token }).strict(),
  z.object({
    step: z.literal("confirm"), token,
    action: z.enum(["REAUTHORISE", "DELETE"]),
    confirmsAuthority: z.literal(true),
    confirmsDecision: z.literal(true),
  }).strict(),
]);

const respond = (data: object, status = 200) =>
  NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
const invalidLink = () => respond({
  error: "INVALID_LINK", message: "This decision link is invalid, expired, or already used.",
}, 404);

export async function POST(request: Request) {
  const parsed = await parseJsonObjectRequest(request, REQUEST_LIMITS.publicFormJson);
  if (!parsed.ok) return parsed.response;
  const input = body.safeParse(parsed.data);
  if (!input.success) return respond({
    error: "INVALID_DECISION", message: "Review the request and confirm your authority and decision.",
  }, 400);
  const ip = getClientIp(request.headers);
  const limited = await enforceRateLimitRules([
    { scope: "guardian:follow-up:ip", identifier: ip, limit: 30, windowMs: 60 * 60_000 },
    { scope: "guardian:follow-up:token", identifier: hashGuardianAuthorizationToken(input.data.token), limit: 10, windowMs: 60 * 60_000 },
  ]);
  if (limited) return limited;
  if (input.data.step === "review") {
    const details = await getGuardianFollowUpDetails(input.data.token);
    return details ? respond(details) : invalidLink();
  }
  try {
    return respond(await decideGuardianFollowUp({ ...input.data, ipFingerprint: securityFingerprint(ip) }));
  } catch (error) {
    if (error instanceof GuardianWithdrawalConflict) return invalidLink();
    throw error;
  }
}
