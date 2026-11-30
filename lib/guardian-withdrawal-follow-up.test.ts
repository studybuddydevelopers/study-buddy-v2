import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const transaction = {
    guardianAuthorization: { findUnique: vi.fn(), findFirst: vi.fn(), create: vi.fn() },
    guardianWithdrawalFollowUp: { findUnique: vi.fn(), upsert: vi.fn(), update: vi.fn(), updateMany: vi.fn() },
    user: { updateMany: vi.fn(), update: vi.fn() },
    accountDeletionRequest: { findUnique: vi.fn(), upsert: vi.fn(), updateMany: vi.fn() },
    guardianAuthorizationEvent: { create: vi.fn() },
  };
  return { transaction, send: vi.fn(), sync: vi.fn(), getUserById: vi.fn() };
});

vi.mock("@/lib/prisma", () => ({
  prisma: { ...mocks.transaction, $transaction: async (run: (tx: typeof mocks.transaction) => unknown) => run(mocks.transaction) },
}));
vi.mock("@/lib/guardian-authorization", async (importOriginal) => ({
  ...await importOriginal<typeof import("./guardian-authorization")>(),
  syncAuthAccountStatus: mocks.sync,
}));
vi.mock("@/lib/security/timeouts", () => ({ fetchWithTimeout: mocks.send }));
vi.mock("@/lib/supabase/admin", () => ({
  getSupabaseAdminClient: () => ({ auth: { admin: { getUserById: mocks.getUserById } } }),
}));
vi.mock("@/lib/supabase/auth-redirect", () => ({ trustedAppOrigin: () => "https://studybuddy.example" }));

import { cancelGuardianDeletion, decideGuardianFollowUp, getGuardianFollowUpDetails, startGuardianFollowUp } from "./guardian-withdrawal-follow-up";

const tx = mocks.transaction;
const operatorCase = { authorizationId: "withdrawn-1", caseReference: "privacy-reference-01", operatorUserId: "operator-1" };
const grant = {
  id: operatorCase.authorizationId, status: "WITHDRAWN", studentUserId: "learner-1", studentEmail: "learner@example.test",
  guardianName: "Test Parent", guardianEmail: "guardian@example.test", relationship: "PARENT",
  student: { deactivatedAt: null, profile: { dateOfBirth: new Date("2012-01-01") } },
};
const decision = { token: "test-confirmation", action: "REAUTHORISE" as const, ipFingerprint: "synthetic" };
const pending = {
  authorizationId: grant.id, action: "REAUTHORISE", status: "PENDING", caseReference: operatorCase.caseReference,
  noticeVersion: "2026-11-26", termsVersion: "2026-11-26",
};

describe("guardian withdrawal follow-up", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.useRealTimers();
    vi.stubEnv("RESEND_API_KEY", "fake-provider");
    vi.stubEnv("TRANSACTIONAL_EMAIL_FROM", "Study Buddy <test@example.test>");
    tx.guardianAuthorization.findUnique.mockResolvedValue(grant);
    tx.guardianAuthorization.findFirst.mockResolvedValue({ id: grant.id });
    tx.user.updateMany.mockResolvedValue({ count: 1 });
    tx.guardianWithdrawalFollowUp.updateMany.mockResolvedValue({ count: 1 });
    mocks.send.mockResolvedValue(new Response(null, { status: 200 }));
    mocks.getUserById.mockResolvedValue({ data: { user: { email: "learner@example.test", email_confirmed_at: "confirmed" } } });
  });

  it("stores a replaceable invitation without granting access or queuing deletion", async () => {
    const result = await startGuardianFollowUp({ ...operatorCase, action: "DELETE" });
    expect(result.guardianNotified).toBe(true);
    expect(tx.guardianWithdrawalFollowUp.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ action: "DELETE", status: "PENDING", tokenHash: expect.stringMatching(/^[0-9a-f]{64}$/) }),
    }));
    expect(tx.accountDeletionRequest.upsert).not.toHaveBeenCalled();
    expect(mocks.send).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mocks.send.mock.calls[0][1].body)).toMatchObject({ to: ["guardian@example.test"] });
  });

  it("cannot replace an already confirmed decision or act on an older withdrawal", async () => {
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValueOnce({ status: "CONFIRMED" });
    await expect(startGuardianFollowUp({ ...operatorCase, action: "REAUTHORISE" })).rejects.toThrow("confirmed decision");
    tx.guardianAuthorization.findFirst.mockResolvedValueOnce({ id: "other-withdrawal" });
    await expect(startGuardianFollowUp({ ...operatorCase, action: "DELETE" })).rejects.toThrow("current withdrawal");
    expect(mocks.send).not.toHaveBeenCalled();
  });

  it("returns minimal review details while a current link remains pending", async () => {
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValue({
      action: "DELETE", status: "PENDING", expiresAt: new Date(Date.now() + 60_000),
      noticeVersion: pending.noticeVersion, termsVersion: pending.termsVersion,
      authorization: { status: "WITHDRAWN", student: {
        accountStatus: "GUARDIAN_AUTHORIZATION_WITHDRAWN", profile: { firstName: "Test" },
      } },
    });
    expect(await getGuardianFollowUpDetails(decision.token)).toEqual({ action: "DELETE", learnerName: "Test" });
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValueOnce({ status: "CONFIRMED" });
    expect(await getGuardianFollowUpDetails(decision.token)).toBeNull();
  });

  it("consumes a matching link, writes a fresh grant and reports both notice outcomes", async () => {
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValue(pending);
    mocks.send.mockResolvedValueOnce(new Response(null, { status: 503 }));
    const result = await decideGuardianFollowUp(decision);
    expect([result.studentNotified, result.guardianNotified].sort()).toEqual([false, true]);
    expect(tx.user.update).toHaveBeenCalledWith({ where: { id: grant.studentUserId }, data: {
      accountStatus: "ACTIVE", aiAccessAuthorized: false, inactiveDeletionAt: null,
    } });
    expect(tx.guardianAuthorization.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ status: "GRANTED", aiAuthorized: false }),
    }));
    expect(mocks.sync).toHaveBeenCalledWith(grant.studentUserId, "ACTIVE");
  });

  it("rejects an expired, replaced or wrongly scoped confirmation", async () => {
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValue(pending);
    await expect(decideGuardianFollowUp({ ...decision, action: "DELETE" })).rejects.toThrow("invalid, expired");
    tx.guardianWithdrawalFollowUp.updateMany.mockResolvedValue({ count: 0 });
    await expect(decideGuardianFollowUp(decision)).rejects.toThrow("invalid, expired");
    expect(tx.user.update).not.toHaveBeenCalled();
  });

  it("queues confirmed deletion with the existing window and preserves the hold", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-30T12:00:00Z"));
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValue({ ...pending, action: "DELETE" });
    tx.accountDeletionRequest.upsert.mockResolvedValue({ id: "deletion-1" });
    const result = await decideGuardianFollowUp({ ...decision, action: "DELETE" });
    expect(result).toMatchObject({ scheduledFor: "2026-12-15T12:00:00.000Z", guardianNotified: true, studentNotified: true });
    expect(tx.accountDeletionRequest.upsert).toHaveBeenCalledWith(expect.objectContaining({
      create: expect.objectContaining({ scheduledFor: new Date(result.scheduledFor!), status: "PENDING" }),
    }));
    expect(tx.user.update).not.toHaveBeenCalled();
    expect(mocks.sync).not.toHaveBeenCalled();
  });

  it("cancels the exact pending deletion and records the decision without restoring access", async () => {
    tx.guardianWithdrawalFollowUp.findUnique.mockResolvedValue({
      ...pending, action: "DELETE", tokenHash: "original", status: "CONFIRMED", deletionRequestId: "deletion-1",
    });
    tx.accountDeletionRequest.updateMany.mockResolvedValue({ count: 1 });
    expect(await cancelGuardianDeletion(operatorCase)).toEqual({ guardianNotified: true, studentNotified: true });
    expect(tx.accountDeletionRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ id: "deletion-1", userId: grant.studentUserId, scheduledFor: { gt: expect.any(Date) } }),
      data: expect.objectContaining({ status: "CANCELLED", scheduledFor: null }),
    }));
    expect(tx.user.update).not.toHaveBeenCalled();
    tx.accountDeletionRequest.updateMany.mockResolvedValue({ count: 0 });
    await expect(cancelGuardianDeletion(operatorCase)).rejects.toThrow("window has closed");
  });
});
