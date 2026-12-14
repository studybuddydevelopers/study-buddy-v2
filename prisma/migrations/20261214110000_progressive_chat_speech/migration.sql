BEGIN;

CREATE TABLE "AiSpeechChunk" (
  "jobId" VARCHAR(64) NOT NULL,
  "offset" INTEGER NOT NULL,
  "pcm" BYTEA NOT NULL,
  CONSTRAINT "AiSpeechChunk_pkey" PRIMARY KEY ("jobId", "offset"),
  CONSTRAINT "AiSpeechChunk_jobId_fkey" FOREIGN KEY ("jobId")
    REFERENCES "AiSpeechJob"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "AiSpeechChunk_pcm_check" CHECK (
    "offset" >= 0 AND "offset" % 2 = 0 AND octet_length("pcm") > 0
    AND octet_length("pcm") % 2 = 0
    AND "offset"::bigint + octet_length("pcm") <= 33554388
  )
);

ALTER TABLE "AiSpeechChunk" ENABLE ROW LEVEL SECURITY;
REVOKE ALL PRIVILEGES ON TABLE "AiSpeechChunk" FROM PUBLIC, anon, authenticated;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'studybuddy_runtime') THEN
    GRANT SELECT, INSERT, DELETE ON "AiSpeechChunk" TO studybuddy_runtime;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'railway_staging_web') THEN
    GRANT SELECT, INSERT, DELETE ON "AiSpeechChunk" TO railway_staging_web;
  END IF;
END $$;

COMMIT;
