import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");

test("the scheduled image keeps both entry points and leaves tooling in the builder", () => {
  const docker = read("ops/jobs/Dockerfile");
  assert.equal(docker.match(/^FROM node:([\d.]+)-\S+@sha256:[0-9a-f]{64} AS build/m)?.[1], read(".nvmrc").trim());
  const runtime = docker.slice(docker.lastIndexOf("FROM "));
  assert.match(runtime, /^FROM gcr\.io\/distroless\/cc-[^ ]+@sha256:[0-9a-f]{64}/);
  assert.doesNotMatch(runtime, /\bnpm\b|COPY \. |\/app\/node_modules\s/);
  assert.match(runtime, /USER nonroot\s+[\s\S]*RUN \["\/usr\/local\/bin\/node"/);
  for (const name of ["account-lifecycle-cron", "security-operations-report"]) {
    const file = "scripts/run-" + name + ".mjs";
    assert.ok(runtime.includes("import './" + file + "'"));
    assert.ok(read("ops/jobs/Dockerfile.dockerignore").includes("!" + file));
    assert.ok(read("ops/jobs/README.md").includes("/usr/local/bin/node " + file));
  }
  assert.match(runtime, /CMD .*process\.exit\(1\)/);
});
