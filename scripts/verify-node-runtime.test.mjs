import assert from "node:assert/strict";
import { test } from "node:test";
import { validateNodeRuntime } from "./verify-node-runtime.mjs";

test("accepts one exact Node version across package, nvm and runtime", () => {
  const result = validateNodeRuntime({
    packageVersion: "24.24.0",
    nvmVersion: "24.24.0\n",
    actualVersion: "24.24.0",
  });

  assert.deepEqual(result.problems, []);
});

test("reports configuration and active-runtime mismatches", () => {
  const result = validateNodeRuntime({
    packageVersion: "24.24.0",
    nvmVersion: "v24.21.0",
    actualVersion: "20.19.0",
  });

  assert.equal(result.problems.length, 2);
  assert.match(result.problems[0], /disagree/);
  assert.match(result.problems[1], /expected 24\.24\.0/);
});


test("the lockfile, CI and speech build follow the project's runtime pin", async () => {
  const { readFile } = await import("node:fs/promises");
  const read = (file) => readFile(new URL("../" + file, import.meta.url), "utf8");
  const version = (await read(".nvmrc")).trim();
  assert.match(version, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(await read("package.json")).engines.node, version);
  assert.equal(JSON.parse(await read("package-lock.json")).packages[""].engines.node, version);
  const ci = await read(".github/workflows/ci.yml");
  const setups = ci.match(/uses: actions\/setup-node@/g) ?? [];
  assert.ok(setups.length > 0);
  assert.equal(ci.match(/node-version-file: \.nvmrc/g)?.length, setups.length);
  const worker = await read("scripts/speech/Dockerfile.railway");
  const pinned = worker.match(/^FROM node:([\d.]+)-\S+@sha256:[a-f0-9]{64} AS worker-build$/m);
  assert.equal(pinned?.[1], version);
});

test("the Railway speech build keeps the non-root render check executable", async () => {
  const { readFile } = await import("node:fs/promises");
  const worker = await readFile(new URL("./speech/Dockerfile.railway", import.meta.url), "utf8");
  assert.doesNotMatch(worker, /^\s*RUN\s+[^\n]*--network(?:=|\s)/im);
  const finalStage = worker.slice(worker.lastIndexOf("FROM "));
  assert.match(finalStage, /USER nonroot[\s\S]*RUN \["\/opt\/study-buddy-speech\/bin\/python", "-B", "scripts\/speech\/check_voices\.py"\]/);
});

test("voice dependencies use a matching Python builder and interpreter, with no installer in the runtime", async () => {
  const { readFile } = await import("node:fs/promises");
  const docker = await readFile(new URL("./speech/Dockerfile.railway", import.meta.url), "utf8");
  const pins = [...docker.matchAll(/^FROM (python:\S+@sha256:[0-9a-f]{64}) AS (speech-build|python-runtime)$/gm)];
  assert.deepEqual(pins.map(match => match[2]), ["speech-build", "python-runtime"]);
  assert.equal(pins[0][1], pins[1][1]);
  assert.match(docker, /pip check[\s\S]+pip uninstall -y setuptools pip/);
  assert.match(docker.slice(docker.lastIndexOf("FROM ")), /find_spec.*ensurepip.*pip.*setuptools/);
});
