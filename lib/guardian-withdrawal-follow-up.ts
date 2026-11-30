import type { GuardianFollowUpAction, Prisma } from "@prisma/client";
import { ageOnDate, CHILD_PRIVACY_NOTICE_VERSION, INDEPENDENT_ACCOUNT_AGE, MINIMUM_ACCOUNT_AGE, TERMS_VERSION } from "@/lib/account-age";
import { permanentDeletionSchedule, inactiveAccountDeletionDate } from "@/lib/account-lifecycle";
import { createGuardianAuthorizationToken, guardianAuthorizationExpiry, hashGuardianAuthorizationToken, syncAuthAccountStatus } from "@/lib/guardian-authorization";
import { GuardianWithdrawalConflict } from "@/lib/guardian-withdrawal";
import { PRIVACY_EMAIL } from "@/lib/legal-entity";
import { prisma } from "@/lib/prisma";
import { logSecurityEvent, securityFingerprint } from "@/lib/security/audit-log";
import { fetchWithTimeout } from "@/lib/security/timeouts";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";
import { trustedAppOrigin } from "@/lib/supabase/auth-redirect";

type OperatorCase = { authorizationId: string; caseReference: string; operatorUserId: string };

async function lockWithdrawnAccount(tx: Prisma.TransactionClient, authorizationId: string) {
  const authorization = await tx.guardianAuthorization.findUnique({
    where: { id: authorizationId },
    include: { student: { select: { deactivatedAt: true, profile: { select: { dateOfBirth: true } } } } },
  });
  if (!authorization || authorization.status !== "WITHDRAWN") {
    throw new GuardianWithdrawalConflict("This authorisation is no longer eligible.");
  }
  const locked = await tx.user.updateMany({
    where: { id: authorization.studentUserId, accountStatus: "GUARDIAN_AUTHORIZATION_WITHDRAWN" },
    data: { accountStatus: "GUARDIAN_AUTHORIZATION_WITHDRAWN" },
  });
  const current = await tx.guardianAuthorization.findFirst({
    where: { studentUserId: authorization.studentUserId, status: "WITHDRAWN" },
    orderBy: [{ withdrawnAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  if (!locked.count || current?.id !== authorization.id) {
    throw new GuardianWithdrawalConflict("This is not the current withdrawal.");
  }
  return authorization;
}

function requireMinor(dateOfBirth: Date | null | undefined, now: Date) {
  const age = dateOfBirth ? ageOnDate(dateOfBirth, now) : NaN;
  if (!Number.isFinite(age) || age < MINIMUM_ACCOUNT_AGE || age >= INDEPENDENT_ACCOUNT_AGE) {
    throw new GuardianWithdrawalConflict("This account needs a separate privacy review.");
  }
}

export async function startGuardianFollowUp(input: OperatorCase & { action: GuardianFollowUpAction }) {
  const { token, tokenHash } = createGuardianAuthorizationToken();
  const expiresAt = guardianAuthorizationExpiry();
  const origin = trustedAppOrigin();
  const authorization = await prisma.$transaction(async (tx) => {
    const current = await lockWithdrawnAccount(tx, input.authorizationId);
    requireMinor(current.student.profile?.dateOfBirth, new Date());
    const followUp = await tx.guardianWithdrawalFollowUp.findUnique({
      where: { authorizationId: current.id }, select: { status: true },
    });
    if (followUp?.status === "CONFIRMED") {
      throw new GuardianWithdrawalConflict("A confirmed decision already exists.");
    }
    const pending = {
      action: input.action,
      status: "PENDING" as const,
      tokenHash,
      expiresAt,
      caseReference: input.caseReference,
      noticeVersion: CHILD_PRIVACY_NOTICE_VERSION,
      termsVersion: TERMS_VERSION,
      deletionRequestId: null,
    };
    await tx.guardianWithdrawalFollowUp.upsert({
      where: { authorizationId: current.id },
      create: { authorizationId: current.id, ...pending },
      update: pending,
    });
    await tx.guardianAuthorizationEvent.create({ data: {
      authorizationId: current.id, eventType: "FOLLOW_UP_REQUESTED", actorType: "PRIVACY_OPERATOR",
      details: { caseReference: input.caseReference, operatorUserId: input.operatorUserId, action: input.action },
    } });
    return current;
  });

  const purpose = input.action === "REAUTHORISE" ? "restore study access" : "confirm permanent deletion";
  const guardianNotified = await sendNotice({
    recipient: "guardian", authorization, key: "invite-" + tokenHash,
    subject: "Review your Study Buddy privacy request",
    message: `We have received a verified request to ${purpose}. Review it using this one-time link before ${expiresAt.toUTCString()}:\n\n${origin}/guardian-withdrawal-decision#token=${token}\n\nThe learner account remains restricted while you decide.`,
  });
  return { guardianNotified };
}

export async function getGuardianFollowUpDetails(token: string) {
  const request = await prisma.guardianWithdrawalFollowUp.findUnique({
    where: { tokenHash: hashGuardianAuthorizationToken(token) },
    select: {
      action: true, status: true, expiresAt: true,
      noticeVersion: true, termsVersion: true,
      authorization: { select: {
        status: true,
        student: { select: { accountStatus: true, profile: { select: { firstName: true } } } },
      } },
    },
  });
  if (request?.status !== "PENDING" || request.expiresAt <= new Date() ||
      request.noticeVersion !== CHILD_PRIVACY_NOTICE_VERSION || request.termsVersion !== TERMS_VERSION ||
      request.authorization.status !== "WITHDRAWN" ||
      request.authorization.student.accountStatus !== "GUARDIAN_AUTHORIZATION_WITHDRAWN") return null;
  return { action: request.action, learnerName: request.authorization.student.profile?.firstName ?? null };
}

export async function decideGuardianFollowUp(input: {
  token: string;
  action: GuardianFollowUpAction;
  ipFingerprint: string;
}) {
  const tokenHash = hashGuardianAuthorizationToken(input.token);
  const decision = await prisma.$transaction(async (tx) => {
    const request = await tx.guardianWithdrawalFollowUp.findUnique({ where: { tokenHash } });
    if (request?.status !== "PENDING" || request.action !== input.action) throw invalidLink();
    const authorization = await lockWithdrawnAccount(tx, request.authorizationId);
    const now = new Date();
    requireMinor(authorization.student.profile?.dateOfBirth, now);
    if (request.noticeVersion !== CHILD_PRIVACY_NOTICE_VERSION || request.termsVersion !== TERMS_VERSION) throw invalidLink();
    const consumed = await tx.guardianWithdrawalFollowUp.updateMany({
      where: { authorizationId: authorization.id, status: "PENDING", tokenHash, expiresAt: { gt: now } },
      data: { status: "CONFIRMED" },
    });
    if (!consumed.count) throw invalidLink();

    let nextStatus: "ACTIVE" | "DEACTIVATED" | undefined;
    let scheduledFor: Date | undefined;
    const userId = authorization.studentUserId;
    if (input.action === "REAUTHORISE") {
      const deactivatedAt = authorization.student.deactivatedAt;
      nextStatus = deactivatedAt ? "DEACTIVATED" : "ACTIVE";
      await tx.user.update({ where: { id: userId }, data: {
        accountStatus: nextStatus, aiAccessAuthorized: false,
        inactiveDeletionAt: deactivatedAt ? inactiveAccountDeletionDate(deactivatedAt) : null,
      } });
      await tx.guardianAuthorization.create({ data: {
        studentUserId: userId,
        studentEmail: authorization.studentEmail,
        guardianName: authorization.guardianName,
        guardianEmail: authorization.guardianEmail,
        relationship: authorization.relationship,
        tokenHash: createGuardianAuthorizationToken().tokenHash,
        tokenExpiresAt: now,
        status: "GRANTED", aiAuthorized: false, decidedAt: now,
        noticeVersion: request.noticeVersion, termsVersion: request.termsVersion,
        verificationMethod: "WITHDRAWAL_FOLLOW_UP_EMAIL",
        events: { create: {
          eventType: "GRANTED", actorType: "GUARDIAN", ipFingerprint: input.ipFingerprint,
          details: { accountAndLearningAuthorized: true, aiAuthorized: false },
        } },
      } });
    } else {
      const existing = await tx.accountDeletionRequest.findUnique({
        where: { userId }, select: { status: true },
      });
      if (existing && existing.status !== "CANCELLED") {
        throw new GuardianWithdrawalConflict("A different deletion request already exists.");
      }
      scheduledFor = permanentDeletionSchedule(now);
      const pending = {
        authUserId: userId, accountFingerprint: securityFingerprint(userId), status: "PENDING" as const,
        requestedAt: now, confirmedAt: now, scheduledFor, confirmationSentAt: null,
        confirmationTokenHash: null, confirmationTokenExpiresAt: null, retentionTriggeredAt: null,
        processingStartedAt: null, completedAt: null, cancelledAt: null, attemptCount: 0, lastFailureCode: null,
      };
      const deletion = await tx.accountDeletionRequest.upsert({
        where: { userId }, create: { userId, ...pending }, update: pending, select: { id: true },
      });
      await tx.guardianWithdrawalFollowUp.update({
        where: { authorizationId: authorization.id }, data: { deletionRequestId: deletion.id },
      });
    }
    await tx.guardianAuthorizationEvent.create({ data: {
      authorizationId: authorization.id,
      eventType: nextStatus ? "REAUTHORISED" : "DELETION_CONFIRMED",
      actorType: "GUARDIAN", ipFingerprint: input.ipFingerprint,
      details: { caseReference: request.caseReference, ...(scheduledFor ? { scheduledFor: scheduledFor.toISOString() } : {}) },
    } });
    return { authorization, nextStatus, scheduledFor };
  });

  if (decision.nextStatus) await syncAuthAccountStatus(decision.authorization.studentUserId, decision.nextStatus);
  const message = decision.scheduledFor
    ? `A verified guardian confirmed permanent deletion. The learner account remains restricted. Contact ${PRIVACY_EMAIL} before ${decision.scheduledFor.toUTCString()} to withdraw the deletion request.`
    : decision.nextStatus === "DEACTIVATED"
      ? "A guardian approved ordinary study again. The learner can sign in and choose whether to reactivate their account. AI remains paused for under-18s."
      : "A guardian approved ordinary study again. The learner can sign in to resume study. AI remains paused for under-18s.";
  const notices = await notifyBoth(decision.authorization, "confirmed-" + tokenHash, message);
  return { action: input.action, scheduledFor: decision.scheduledFor?.toISOString(), ...notices };
}

export async function cancelGuardianDeletion(input: OperatorCase) {
  const result = await prisma.$transaction(async (tx) => {
    const authorization = await lockWithdrawnAccount(tx, input.authorizationId);
    const followUp = await tx.guardianWithdrawalFollowUp.findUnique({ where: { authorizationId: authorization.id } });
    if (followUp?.status !== "CONFIRMED" || followUp.action !== "DELETE" || !followUp.deletionRequestId) {
      throw new GuardianWithdrawalConflict("No confirmed guardian deletion can be cancelled.");
    }
    const now = new Date();
    const cancelled = await tx.accountDeletionRequest.updateMany({
      where: {
        id: followUp.deletionRequestId, userId: authorization.studentUserId, status: "PENDING",
        scheduledFor: { gt: now }, retentionTriggeredAt: null,
      },
      data: { status: "CANCELLED", cancelledAt: now, scheduledFor: null },
    });
    if (!cancelled.count) throw new GuardianWithdrawalConflict("The cancellation window has closed.");
    await tx.guardianWithdrawalFollowUp.update({
      where: { authorizationId: authorization.id }, data: { status: "CANCELLED" },
    });
    await tx.guardianAuthorizationEvent.create({ data: {
      authorizationId: authorization.id, eventType: "DELETION_CANCELLED", actorType: "PRIVACY_OPERATOR",
      details: { caseReference: input.caseReference, operatorUserId: input.operatorUserId },
    } });
    return { authorization, tokenHash: followUp.tokenHash };
  });
  return notifyBoth(result.authorization, "cancelled-" + result.tokenHash,
    "The permanent deletion request was cancelled. The learner account remains restricted until a guardian gives fresh approval.");
}

function invalidLink() {
  return new GuardianWithdrawalConflict("This decision link is invalid, expired, or already used.");
}

type NoticeTarget = { guardianEmail: string; studentUserId: string };

async function notifyBoth(authorization: NoticeTarget, key: string, message: string) {
  const subject = "Study Buddy guardian decision update";
  const [studentNotified, guardianNotified] = await Promise.all([
    sendNotice({ recipient: "student", authorization, key, subject, message }),
    sendNotice({ recipient: "guardian", authorization, key, subject, message }),
  ]);
  return { studentNotified, guardianNotified };
}

async function sendNotice(input: {
  recipient: "guardian" | "student"; authorization: NoticeTarget; key: string; subject: string; message: string;
}) {
  try {
    const apiKey = process.env.RESEND_API_KEY?.trim();
    const from = process.env.TRANSACTIONAL_EMAIL_FROM?.trim();
    if (!apiKey || !from) throw new Error("Email delivery unavailable.");
    let email = input.authorization.guardianEmail;
    if (input.recipient === "student") {
      const { data, error } = await getSupabaseAdminClient().auth.admin.getUserById(input.authorization.studentUserId);
      if (error || !data.user?.email || !data.user.email_confirmed_at) throw new Error("Learner email unavailable.");
      email = data.user.email;
    }
    const response = await fetchWithTimeout("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json",
        "Idempotency-Key": `guardian-follow-up-${input.key}-${input.recipient}`,
      },
      body: JSON.stringify({
        from, to: [email], reply_to: PRIVACY_EMAIL, subject: input.subject,
        text: `${input.message}\n\nQuestions? Contact ${PRIVACY_EMAIL}.`,
      }),
    });
    if (!response.ok) throw new Error("Email delivery unavailable.");
    return true;
  } catch {
    logSecurityEvent("guardian_follow_up_notice_failed", "warn", {
      accountFingerprint: securityFingerprint(input.authorization.studentUserId), recipient: input.recipient,
    });
    return false;
  }
}
