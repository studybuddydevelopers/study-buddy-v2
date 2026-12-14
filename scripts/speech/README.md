# Chat read-aloud

Chat settings offer **British English** and **American English**. British
English is the default. A saved Jude preference maps to British English
and a saved Idera preference maps to American English. The new model takes
over from both former voices.

The web app queues requests for authenticated learners and polls until the
worker has audio. The worker runs Kokoro-82M with ONNX Runtime on CPU. It
keeps the model loaded between jobs and generates audio offline. Learner
text stays with the app and its private Railway worker. Audio for a completed
assistant message is served to the owner and expires after 30 minutes.

## Provision a local worker

From the repository root with Python 3.11 installed, create a virtual
environment and download the pinned assets.

```bash
python3.11 -m venv output/english-voices/.venv
output/english-voices/.venv/bin/pip install -r scripts/speech/requirements.txt
python3.11 scripts/speech/provision.py output/english-voices
```

The installer checks the model and speaker file against their published
SHA-256 digests. Keep the model files, runtime and generated clips under
the ignored `output/` directory. Set `STUDY_BUDDY_VOICE_DIR` and
`STUDY_BUDDY_VOICE_PYTHON` on the worker if using different paths.

The British voice is Kokoro's `bf_emma`. The American voice is `af_heart`.
The weights and speaker files are open-source. See the
[Kokoro model card](https://huggingface.co/hexgrad/Kokoro-82M) and the
[Kokoro ONNX release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.1).

## Local verification

The [isolated Next.js E2E harness](../../docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution)
sets up disposable Postgres and runs the real worker with synthetic WAV data
by default. It verifies queueing, both voice settings, and playback in the
browser without a model download.

To exercise both real voices through the same harness, use the provisioned
paths when running the speech test.

```bash
export STUDY_BUDDY_VOICE_DIR="$PWD/output/english-voices"
export STUDY_BUDDY_VOICE_PYTHON="$STUDY_BUDDY_VOICE_DIR/.venv/bin/python"
npm run test:e2e -- chat-speech.spec.ts
```

The spec attaches both clips to the Playwright report. Use short replies,
longer examples with amounts and mathematical wording when checking
clarity. Record the exact revision, time to playback and listening results
in the restricted task record.

## Staging rollout

Use the [migration runbook](../../docs/DEPLOYMENT.md#database-changes)
to identify the staging database and migration credentials. Pause the staging
web read-aloud flag for the worker and web rollout. Apply
`20261214100000_clear_english_chat_voices` before releasing the new web app.
The migration sets the default and allows the English locale identifiers
in queue rows. The worker claims the new identifiers, and former jobs
expire on their original schedule.

The existing private Railway service uses the staging runtime database URL,
one replica and `RAILWAY_DOCKERFILE_PATH=scripts/speech/Dockerfile.railway`.
The image installs the runtime, checks the model files, and starts
`node speech-worker.mjs`. The service has no public HTTP port. Build it
locally with Docker if needed.

```bash
docker build -f scripts/speech/Dockerfile.railway -t study-buddy-speech .
```

After the new staging web and worker revisions are healthy, enable
`STUDY_BUDDY_CHAT_SPEECH_ENABLED=true` on the staging web service. Test with
a disposable account and record the deployed revision before considering
production. Set the flag back to `false` to pause playback during an incident.
