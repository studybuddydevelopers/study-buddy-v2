# Local chat speech

## Resume this feature

PR #99 merged the read-aloud source and browser checks into protected staging
on 13 December 2026. Local model tests used disposable PostgreSQL and the
Mac's provisioned runtime. PR #102 adds a private queue and separate Linux
worker. Live staging playback still needs its own evidence. Keep model files, generated audio and local env files
outside Git. [Feature checkpoint](../../docs/AI_CONTINUATION.md#nigerian-read-aloud-handoff)

## Runtime setup

Chat speech uses YarnGPT2 and its WavTokenizer decoder in a separate worker
process. The original Mac has a provisioned collection in
`output/nigerian-voices` with `.yarn-venv`, `yarn-runtime` and
`models/huggingface`. Install those dependencies separately from npm.

Set `STUDY_BUDDY_VOICE_DIR` on the worker to the provisioned collection. The
default is `output/nigerian-voices`. Set `STUDY_BUDDY_VOICE_PYTHON` to the
interpreter if it differs from `<voice directory>/.yarn-venv/bin/python`.
The generator uses Apple MPS when available and CPU otherwise. The Railway
image provisions its own pinned Python and model files.

Set `STUDY_BUDDY_CHAT_SPEECH_ENABLED=true` on the web service only after
verifying the worker. With the setting off, chat hides the voice controls and
the speech endpoint reports that read-aloud is unavailable.

### Private Railway worker

Build the standalone Linux speech worker image before selecting it on a
Railway service. From the repository root, run:

```bash
docker build -f scripts/speech/Dockerfile.railway -t study-buddy-speech .
```

Use a separate private staging service with one replica and the start command
`node speech-worker.mjs`. Set `RAILWAY_DOCKERFILE_PATH=scripts/speech/Dockerfile.railway`
on that service and give it the verified staging runtime database URL.
The worker does not listen on a public port or need an Auth or email API key.
The image installs the model from pinned upstream revisions and verifies its
weights, decoder, configuration and speaker files. Inference runs offline and
keeps one model process warm across jobs. The normal web service can use Railpack.

Apply the queue migration for the intended database before starting the worker.
The queue stores a message reference and voice instead of copying the source text.
Results are private and expire. The worker removes expired jobs and validates the
current message and account before rendering or saving audio. One worker processes
one job at a time, and an expired worker lease can be claimed again.

Leave the web flag `STUDY_BUDDY_CHAT_SPEECH_ENABLED=false` until the private worker
is ready. Verify both voices and measure time to first audio for representative
short and longer answers. Starting a job returns immediately and the browser
polls while the worker generates the WAV. Keep production activation separate.

## Local verification

On 13 December 2026, revision `1bd131a` passed the speech E2E spec in
Next.js development mode on the original Mac. It used the local voice runtime,
a newly created disposable Docker PostgreSQL database with all migrations,
and synthetic local authentication. Both voices produced WAV audio, browser
and server cache reuse passed, and the Idera preference persisted after a
refresh. This did not test a shared development, staging or production
environment, and does not replace human listening review. The temporary
Playwright configuration used the standard E2E harness with its app command
changed to `npm run dev`; obtain the runtime as described above and follow
the isolated harness before repeating the check.

On 14 December an isolated Railway CPU benchmark generated short WAV clips for
both voices. A longer response exceeded the time available for a synchronous
browser request, including with lower-precision inference. The new queued path
decouples the request deadline from generation. Measure playback latency before
using it in a shared trial. The samples and detailed timings are in the private
test handoff.

Use the fixture browser case for playback controls and preference handling
with simulated audio.

```bash
npm run test:browser -- --project=chromium chat-speech.spec.ts
```

The [isolated Next.js E2E harness](../../docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution)
enables read-aloud and uses a synthetic WAV generator by default. This verifies
the app's authenticated playback, cache and preference flows in CI. The harness
applies the migration chain to its disposable database.

To exercise the actual model, build the app using the same harness and supply
the provisioned runtime paths explicitly when running the speech spec.

```bash
export STUDY_BUDDY_VOICE_DIR=/path/to/provisioned/voice-collection
export STUDY_BUDDY_VOICE_PYTHON="$STUDY_BUDDY_VOICE_DIR/.yarn-venv/bin/python"
npm run test:e2e -- chat-speech.spec.ts
```

The spec attaches both clips to the Playwright report. Compare the actual model
clips with their source text before signing off either voice. The original
test machine also has an archived listening page under the ignored
`output/nigerian-voices/` collection.

## Shared release

Follow the [migration runbook](../../docs/DEPLOYMENT.md#database-changes) to
confirm the staging Supabase project and migration credentials. Apply the
reviewed `20261214090000_queue_chat_speech` migration before starting the
worker. The earlier `20261211090000_chat_voice` migration supplies the saved
voice preference. Enable read-aloud after provisioning
and verifying the staging runtime, then test the full feature before seeking
production approval.

The per-account preference defaults to Jude. Chat settings offer Jude and Idera. Playback is available for completed assistant messages in
the authenticated learner's active chat. The generator accepts responses up to
4,000 characters. Markdown cleanup is basic, so include maths and longer answers
in the listening review.

The queue coalesces requests for the same message version and voice. The browser
keeps up to 12 clips while the chat is mounted. When the queue is full, the
learner can try again after an existing job finishes. Stopping playback also stops
browser polling. The worker can finish an already queued job for reuse.

YarnGPT2: https://huggingface.co/saheedniyi/YarnGPT2 (Apache 2.0). Runtime: https://github.com/saheedniyi02/yarngpt (MIT). WavTokenizer: https://huggingface.co/novateur/WavTokenizer-large-speech-75token (MIT). Review the model and data provenance for the intended deployment.
