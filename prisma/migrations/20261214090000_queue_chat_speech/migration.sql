BEGIN;

CREATE TYPE "AiSpeechJobStatus" AS ENUM ('QUEUED', 'RUNNING', 'READY', 'FAILED');

CREATE TABLE "AiSpeechJob" (
  "id" VARCHAR(64) PRIMARY KEY,
  "messageId" TEXT NOT NULL,
  "voice" VARCHAR(5) NOT NULL,
  "status" "AiSpeechJobStatus" NOT NULL DEFAULT 'QUEUED',
  "attempts" INTEGER NOT NULL DEFAULT 0,
  "leaseToken" UUID,
  "leaseUntil" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "audio" BYTEA,
  CONSTRAINT "AiSpeechJob_messageId_fkey" FOREIGN KEY ("messageId")
    REFERENCES "AiChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiSpeechJob_voice_check" CHECK ("voice" IN ('jude', 'idera')),
  CONSTRAINT "AiSpeechJob_audio_check" CHECK (
    ("status" = 'READY' AND "audio" IS NOT NULL AND octet_length("audio") <= 33554432)
    OR ("status" <> 'READY' AND "audio" IS NULL)
  )
);

CREATE INDEX "AiSpeechJob_status_createdAt_id_idx" ON "AiSpeechJob" ("status", "createdAt", "id");
CREATE INDEX "AiSpeechJob_expiresAt_idx" ON "AiSpeechJob" ("expiresAt");
CREATE INDEX "AiSpeechJob_messageId_idx" ON "AiSpeechJob" ("messageId");

ALTER TABLE "AiSpeechJob" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "AiSpeechJob" FROM PUBLIC, anon, authenticated;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studybuddy_runtime') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "AiSpeechJob" TO studybuddy_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'railway_staging_web') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON "AiSpeechJob" TO railway_staging_web;
  END IF;
END $$;

COMMIT;
