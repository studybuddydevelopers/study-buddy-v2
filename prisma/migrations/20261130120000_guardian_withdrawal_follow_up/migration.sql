BEGIN;

ALTER TYPE "GuardianAuthorizationEventType" ADD VALUE 'FOLLOW_UP_REQUESTED';
ALTER TYPE "GuardianAuthorizationEventType" ADD VALUE 'REAUTHORISED';
ALTER TYPE "GuardianAuthorizationEventType" ADD VALUE 'DELETION_CONFIRMED';
ALTER TYPE "GuardianAuthorizationEventType" ADD VALUE 'DELETION_CANCELLED';

CREATE TYPE "GuardianFollowUpAction" AS ENUM ('REAUTHORISE', 'DELETE');
CREATE TYPE "GuardianFollowUpStatus" AS ENUM ('PENDING', 'CONFIRMED', 'CANCELLED');

CREATE TABLE "GuardianWithdrawalFollowUp" (
  "authorizationId" TEXT NOT NULL,
  "action" "GuardianFollowUpAction" NOT NULL,
  "status" "GuardianFollowUpStatus" NOT NULL DEFAULT 'PENDING',
  "tokenHash" VARCHAR(64) NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "caseReference" VARCHAR(80) NOT NULL,
  "noticeVersion" VARCHAR(32) NOT NULL,
  "termsVersion" VARCHAR(32) NOT NULL,
  "deletionRequestId" TEXT,
  CONSTRAINT "GuardianWithdrawalFollowUp_pkey" PRIMARY KEY ("authorizationId"),
  CONSTRAINT "GuardianWithdrawalFollowUp_authorizationId_fkey"
    FOREIGN KEY ("authorizationId") REFERENCES "GuardianAuthorization"("id")
    ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "GuardianWithdrawalFollowUp_tokenHash_key" ON "GuardianWithdrawalFollowUp" ("tokenHash");

ALTER TABLE "GuardianWithdrawalFollowUp" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON "GuardianWithdrawalFollowUp" FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studybuddy_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "GuardianWithdrawalFollowUp" TO studybuddy_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'railway_staging_web') THEN
    GRANT SELECT, INSERT, UPDATE ON "GuardianWithdrawalFollowUp" TO railway_staging_web;
  END IF;
END $$;

COMMIT;
