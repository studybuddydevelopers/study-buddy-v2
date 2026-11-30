import { NextResponse } from "next/server";
import { z } from "zod";
import { GuardianWithdrawalConflict, requireGuardianWithdrawalOperator, withdrawGuardianAuthorisation } from "@/lib/guardian-withdrawal";
import { cancelGuardianDeletion, startGuardianFollowUp } from "@/lib/guardian-withdrawal-follow-up";
import { parseJsonObjectRequest, REQUEST_LIMITS } from "@/lib/security/request-body";
import { enforceRateLimitRules } from "@/lib/security/rate-limit";

const verifiedWithdrawal = z.object({
  authorizationId: z.string().uuid(),
  caseReference: z.string().trim().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{7,79}$/),
  verified: z.literal(true),
  action: z.enum(["WITHDRAW", "REAUTHORISE", "DELETE", "CANCEL_DELETION"]).default("WITHDRAW"),
}).strict();

export async function POST(request: Request) {
  const auth = await requireGuardianWithdrawalOperator();
  if ("errorResponse" in auth) return auth.errorResponse;
  const body = await parseJsonObjectRequest(request, REQUEST_LIMITS.publicFormJson);
  if (!body.ok) return body.response;
  const input = verifiedWithdrawal.safeParse(body.data);
  if (!input.success) {
    return NextResponse.json(
      { error: "INVALID_WITHDRAWAL", message: "Enter the authorisation ID and private case reference, and confirm verification." },
      { status: 400 },
    );
  }
  try {
    const { action, ...reference } = input.data;
    const operatorCase = { ...reference, operatorUserId: auth.dbUser.id };
    const response = (data: object) => NextResponse.json(data, { headers: { "Cache-Control": "no-store" } });
    if (action === "WITHDRAW") {
      return response({ restricted: true, ...await withdrawGuardianAuthorisation(operatorCase) });
    }
    const limited = await enforceRateLimitRules([
      { scope: "guardian:follow-up:staff", identifier: auth.dbUser.id, limit: 15, windowMs: 60 * 60_000 },
    ]);
    if (limited) return limited;
    if (action === "CANCEL_DELETION") {
      return response({ restricted: true, ...await cancelGuardianDeletion(operatorCase) });
    }
    return response({ restricted: true, ...await startGuardianFollowUp({ ...operatorCase, action }) });
  } catch (error) {
    if (!(error instanceof GuardianWithdrawalConflict)) throw error;
    return NextResponse.json({ error: "WITHDRAWAL_CONFLICT", message: error.message }, { status: 409 });
  }
}
