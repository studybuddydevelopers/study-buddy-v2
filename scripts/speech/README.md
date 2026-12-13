# Local chat speech

## Resume this feature

The 12 December handover describes a local working-tree prototype. The reported
build and end-to-end run used a disposable database and the Mac's installed
runtime. Reviewable source, Linux provisioning and a shared-environment release
still need their own evidence. Keep the model files, generated audio, and local
env files outside Git. See the [feature checkpoint](../../docs/AI_CONTINUATION.md#nigerian-read-aloud-handoff).

## Runtime setup

Chat speech uses YarnGPT2 and its WavTokenizer decoder on the application server. It does not call a paid speech API. The model files, Python environment and upstream runtime are not checked into the application: install them on the machine that runs the Next.js server. The existing local voice collection is under `output/nigerian-voices` on the development Mac. This folder contains `.yarn-venv`, `yarn-runtime` and `models/huggingface` from the voice experiments; it is not a portable dependency bundle.

Set `STUDY_BUDDY_VOICE_DIR` to the installed voice collection directory. The default is `output/nigerian-voices` relative to the application root. Set `STUDY_BUDDY_VOICE_PYTHON` to the Python interpreter containing PyTorch, Transformers, SciPy and the YarnGPT runtime dependencies if it is not `<voice directory>/.yarn-venv/bin/python`. The runtime and checkpoint layout expected by `generate.py` matches the existing local collection. YarnGPT2 model and tokenizer, the WavTokenizer large checkpoint and the medium tokenizer YAML must be installed in the collection's Hugging Face cache. Model generation is configured offline. These resources are not installed by `npm install` and must be provisioned separately on each host; the local Mac installation does not automatically exist in a deployed server or serverless function.

The local interpreter inspection found Python 3.11.15, PyTorch 2.15.0,
Transformers 4.47.1, SciPy 1.17.1 and NumPy 2.4.6. Treat these as evidence
about the existing Mac environment. For a Railway trial, the next owner needs
to pin the upstream runtime and model revisions, recreate the environment on
Linux, and test generation there with the intended memory and timeout settings.
The generator uses Apple MPS when available and CPU otherwise. Record cold
generation time, peak memory, and model provenance privately.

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

Use the fixture browser case for playback controls and preference handling
with simulated audio.

```bash
npm run test:browser -- --project=chromium chat-speech.spec.ts
```

For actual WAVs, follow the [isolated Next.js harness](../../docs/testing/REAL_NEXT_E2E_HARNESS.md#local-execution),
with both voice runtime settings available to the test server. The harness
applies the migration chain to its disposable database. Run the speech spec
after building the app.

```bash
npm run test:e2e -- chat-speech.spec.ts
```

The real-model spec is currently discovered by the normal E2E configuration
and writes listening artifacts to a macOS-specific path. Before opening the
feature release PR, make the default CI run reproducible and give the real-model
check an explicit provisioned runner and portable artifact path. Keep the
automated fixture and real audio evidence distinct. Use the generated audio
for a human comparison with the source text before signing off either voice.
On the original test machine, open `output/nigerian-voices/chat-test.html` for
the two chat-generated clips. On another machine, obtain the synthetic clips
from the handoff owner or regenerate them with the isolated test.

## Shared release

Follow the [migration runbook](../../docs/DEPLOYMENT.md#database-changes) to
confirm the staging Supabase project and migration credentials. An authorised
staging trial needs the provisioned speech runtime and the reviewed
`20261211090000_chat_voice` migration before serving the updated app. Test the
full feature in staging before seeking production approval.

The migration adds a per-account preference, defaulting to Jude. Chat settings
offer Jude and Idera. Playback is available for completed assistant messages in
the authenticated learner's active chat. The generator accepts responses up to
4,000 characters. Markdown cleanup is basic, so include maths and longer answers
in the listening review.

The server serializes generation jobs, coalesces concurrent requests for the same content and stores up to 32 MiB in a process-local memory cache keyed by account, message, content and voice. The browser additionally keeps up to 12 clips while the chat is mounted. Neither cache is durable or shared between server instances; a restart or eviction regenerates speech. Audio is never stored in a public HTTP cache. Cold generation loads models per request and can be slow and memory intensive, especially for long responses. This implementation needs a server with sufficient memory, Python and model files, and a request timeout long enough for generation; it is not automatically suitable for a serverless deployment. If generation is unavailable, the user sees an error and can retry.

YarnGPT2: https://huggingface.co/saheedniyi/YarnGPT2 (Apache 2.0). Runtime: https://github.com/saheedniyi02/yarngpt (MIT). WavTokenizer: https://huggingface.co/novateur/WavTokenizer-large-speech-75token (MIT). Review the model and data provenance for the intended deployment.
