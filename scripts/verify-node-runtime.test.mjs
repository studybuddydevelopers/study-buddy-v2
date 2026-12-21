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

test("the lockfile and CI follow the project's runtime pin", async () => {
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
});
