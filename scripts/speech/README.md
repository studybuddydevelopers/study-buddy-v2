# Local chat speech

## Resume this feature

PR #99 merged the read-aloud source and browser checks into protected staging
on 13 December 2026. Local model tests used disposable PostgreSQL and the
Mac's provisioned runtime. Linux provisioning and staging playback still need
their own evidence. Keep model files, generated audio and local env files
outside Git. [Feature checkpoint](../../docs/AI_CONTINUATION.md#nigerian-read-aloud-handoff)

## Runtime setup

Chat speech uses YarnGPT2 and its WavTokenizer decoder on the application server. It does not call a paid speech API. The model files, Python environment and upstream runtime are not checked into the application: install them on the machine that runs the Next.js server. The existing local voice collection is under `output/nigerian-voices` on the development Mac. This folder contains `.yarn-venv`, `yarn-runtime` and `models/huggingface` from the voice experiments; it is not a portable dependency bundle.

Set `STUDY_BUDDY_VOICE_DIR` to the installed voice collection directory. The default is `output/nigerian-voices` relative to the application root. Set `STUDY_BUDDY_VOICE_PYTHON` to the Python interpreter containing PyTorch, Transformers, SciPy and the YarnGPT runtime dependencies if it is not `<voice directory>/.yarn-venv/bin/python`. The runtime and checkpoint layout expected by `generate.py` matches the existing local collection. YarnGPT2 model and tokenizer, the WavTokenizer large checkpoint and the medium tokenizer YAML must be installed in the collection's Hugging Face cache. Model generation is configured offline. These resources are not installed by `npm install` and must be provisioned separately on each host; the local Mac installation does not automatically exist in a deployed server or serverless function.

Set `STUDY_BUDDY_CHAT_SPEECH_ENABLED=true` on the server after verifying that it
can generate audio. With the setting off, chat hides the voice controls and the
speech endpoint returns an unavailable response.

The local interpreter inspection found Python 3.11.15, PyTorch 2.15.0,
Transformers 4.47.1, SciPy 1.17.1 and NumPy 2.4.6. Treat these as evidence
about the existing Mac environment. For a Railway trial, the next owner needs
to pin the upstream runtime and model revisions, recreate the environment on
Linux, and test generation there with the intended memory and timeout settings.
The generator uses Apple MPS when available and CPU otherwise. Record cold
generation time, peak memory, and model provenance privately.

### Optional Railway image

Build the app and its Linux speech runtime with the same Dockerfile locally
before selecting it on a Railway service. From the repository root, run:

```bash
docker build -f scripts/speech/Dockerfile.railway -t study-buddy-speech .
```

On the protected staging **web** service, set
`RAILWAY_DOCKERFILE_PATH=scripts/speech/Dockerfile.railway` to select this
image. The image includes Ghostscript and accepts the existing browser-safe
Supabase and CAPTCHA build arguments. It installs the model from pinned
upstream revisions and checks its weights, decoder, configuration and speaker
files before bundling them. Inference uses the bundled files offline.

Leave `STUDY_BUDDY_CHAT_SPEECH_ENABLED=false` during the image rollout.
Verify the deployed app's health and generate both voices using a brief
synthetic passage. Measure a representative tutor answer on the same CPU class
and compare its generation time with the access proxy's request timeout. The
endpoint waits for the complete WAV before replying. Once generation is
consistently within the proxy limit, enable the flag for a protected staging
trial and verify playback through the browser. To revert the image, disable
speech and remove the Dockerfile selection from that service's variables.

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
browser request, including with lower-precision inference. Staging playback
remains disabled pending an inference or delivery path that can handle longer
answers. The synthetic clips and detailed equipment and timing records are in
the private test handoff.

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
reviewed `20261211090000_chat_voice` migration before serving the updated app
because settings reads use the new column. Enable read-aloud after provisioning
and verifying the staging runtime, then test the full feature before seeking
production approval.

The migration adds a per-account preference, defaulting to Jude. Chat settings
offer Jude and Idera. Playback is available for completed assistant messages in
the authenticated learner's active chat. The generator accepts responses up to
4,000 characters. Markdown cleanup is basic, so include maths and longer answers
in the listening review.

The server runs one generation job at a time with one queued job and coalesces
concurrent requests for the same content. The process-local cache holds up to
32 MiB, and the browser keeps up to 12 clips while the chat is mounted. A restart
or eviction regenerates speech. Cold generation loads the models per job and
can be slow and memory intensive. When the queue is full, the learner can retry.

YarnGPT2: https://huggingface.co/saheedniyi/YarnGPT2 (Apache 2.0). Runtime: https://github.com/saheedniyi02/yarngpt (MIT). WavTokenizer: https://huggingface.co/novateur/WavTokenizer-large-speech-75token (MIT). Review the model and data provenance for the intended deployment.
