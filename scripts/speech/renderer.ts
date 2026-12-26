import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { randomUUID } from "node:crypto";
import { readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { SPEECH_MAX_AUDIO_BYTES } from "@/lib/ai/speech/pcm";
import type { SpeechVoice } from "@/lib/ai/speech/voices";

export function createSpeechRenderer() {
  let child: ChildProcessWithoutNullStreams | undefined;

  function start() {
    const voiceDir = process.env.STUDY_BUDDY_VOICE_DIR || join(process.cwd(), "output/english-voices");
    const python = process.env.STUDY_BUDDY_VOICE_PYTHON || join(voiceDir, ".venv/bin/python");
    const processHandle = spawn(python, [join(process.cwd(), "scripts/speech/generate.py"), "--worker"], {
      cwd: tmpdir(),
      stdio: "pipe",
      env: {
        NODE_ENV: process.env.NODE_ENV,
        PATH: process.env.PATH,
        HOME: process.env.HOME,
        TMPDIR: tmpdir(),
        LANG: "C.UTF-8",
        LC_ALL: "C.UTF-8",
        PYTHONNOUSERSITE: "1",
        PYTHONDONTWRITEBYTECODE: "1",
        STUDY_BUDDY_VOICE_DIR: voiceDir,
        STUDY_BUDDY_E2E_TEST_MODE: process.env.STUDY_BUDDY_E2E_TEST_MODE,
      },
    });
    // Library diagnostics can contain model input and stay out of app logs.
    processHandle.stderr.resume();
    processHandle.stdin.on("error", () => {});
    processHandle.on("error", () => {
      if (child === processHandle) child = undefined;
    });
    processHandle.on("close", () => {
      if (child === processHandle) child = undefined;
    });
    return processHandle;
  }

  function stop() {
    child?.kill("SIGKILL");
  }

  async function render(text: string, voice: SpeechVoice, signal: AbortSignal) {
    signal.throwIfAborted();
    const processHandle = child ??= start();
    const output = join(tmpdir(), `study-buddy-speech-${randomUUID()}.wav`);
    try {
      await new Promise<void>((resolve, reject) => {
        const reader = createInterface({ input: processHandle.stdout });
        const abort = () => { processHandle.kill("SIGKILL"); };
        const cleanup = () => {
          signal.removeEventListener("abort", abort);
          processHandle.off("close", exited);
          processHandle.off("error", exited);
          reader.close();
        };
        const exited = () => {
          cleanup();
          reject(new Error("Speech process exited"));
        };
        processHandle.once("close", exited);
        processHandle.once("error", exited);
        reader.on("line", (line) => {
          if (line !== "READY" && line !== "FAILED") return;
          cleanup();
          if (line === "READY" && !signal.aborted) resolve();
          else reject(new Error("Speech generation failed"));
        });
        signal.addEventListener("abort", abort, { once: true });
        processHandle.stdin.write(JSON.stringify({ text, voice, output }) + "\n", (error) => {
          if (error) abort();
        });
      });
      const size = (await stat(output)).size;
      if (size < 44 || size > SPEECH_MAX_AUDIO_BYTES) throw new Error("Invalid speech output size");
      const audio = await readFile(output);
      if (audio.toString("ascii", 0, 4) !== "RIFF" || audio.toString("ascii", 8, 12) !== "WAVE") {
        throw new Error("Invalid speech output format");
      }
      return audio;
    } finally {
      await rm(output, { force: true });
    }
  }

  return { render, stop };
}
