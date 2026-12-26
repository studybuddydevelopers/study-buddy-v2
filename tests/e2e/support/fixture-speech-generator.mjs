#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, resolve } from "node:path";
import { createInterface } from "node:readline";
import { setTimeout as delay } from "node:timers/promises";

if (process.env.STUDY_BUDDY_E2E_TEST_MODE !== "true") {
  throw new Error("The speech fixture requires the isolated browser harness.");
}

if (process.env.LC_ALL !== "C.UTF-8" || process.env.PYTHONNOUSERSITE !== "1" || process.env.DATABASE_URL) {
  throw new Error("Unexpected speech renderer environment.");
}

let rejectedBritishPhrase = false;
for await (const input of createInterface({ input: process.stdin })) {
  const { output, voice, text } = JSON.parse(input);
  const file = resolve(output);
  if (
    dirname(file) !== resolve(tmpdir()) ||
    !/^study-buddy-speech-[a-f0-9-]+\.wav$/.test(basename(file)) ||
    (voice !== "en-GB" && voice !== "en-US")
  ) {
    throw new Error("Invalid speech fixture request.");
  }

  if (text.startsWith("Let us work through")) {
    await delay(2_500);
    if (voice === "en-GB" && !rejectedBritishPhrase) {
      rejectedBritishPhrase = true;
      console.log("FAILED");
      continue;
    }
  }
  const sampleRate = 24_000;
  const sampleCount = sampleRate * 2;
  const wav = Buffer.alloc(44 + sampleCount * 2);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(wav.length - 8, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24);
  wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(sampleCount * 2, 40);
  // Mark the selected voice in otherwise silent audio.
  wav.writeInt16LE(voice === "en-GB" ? 1 : 2, 44);
  wav.writeUInt32LE(process.pid, 46);
  await writeFile(file, wav);
  console.log("READY");
}
