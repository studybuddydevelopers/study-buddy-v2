BEGIN;

ALTER TABLE "UserSettings" ALTER COLUMN "chatVoice" SET DEFAULT 'en-GB';

-- Older jobs expire on their original schedule. The new worker only claims the English voices.
ALTER TABLE "AiSpeechJob"
  DROP CONSTRAINT "AiSpeechJob_voice_check",
  ADD CONSTRAINT "AiSpeechJob_voice_check" CHECK ("voice" IN ('jude', 'idera', 'en-GB', 'en-US'));

COMMIT;
