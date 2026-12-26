import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = name => readFileSync(new URL("../" + name, import.meta.url), "utf8");
const docker = read("ops/web/Dockerfile");

test("web images use pinned builders, public arguments and a direct non-root runtime", () => {
  const nodePins = [...docker.matchAll(/^FROM node:([\d.]+)-\S+@sha256:([a-f0-9]{64}) AS /gm)];
  assert.equal(nodePins.length, 2);
  assert.equal(nodePins[0][1], read(".nvmrc").trim());
  assert.equal(nodePins[0][2], nodePins[1][2]);
  assert.match(docker, /^FROM gcr\.io\/distroless\/cc-\S+@sha256:[a-f0-9]{64} AS base$/m);
  assert.match(docker, /npm run build && npm run runtime:prune/);
  const args = [...docker.matchAll(/^ARG (.+)$/gm)].map(match => match[1]);
  assert.ok(args.every(name => /^NEXT_PUBLIC_[A-Z_]+$/.test(name)));
  for (const key of ["SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "TURNSTILE_SITE_KEY", "CAPTCHA_PROVIDER", "CAPTCHA_ENABLED"]) {
    assert.ok(args.includes("NEXT_PUBLIC_" + key));
  }
  const runtime = docker.slice(docker.lastIndexOf("FROM "));
  assert.doesNotMatch(runtime, /\bnpm\b|COPY \. /);
  assert.match(runtime, /USER nonroot\s+RUN .*check-runtime\.mjs/);
  assert.match(runtime, /CMD \["\/usr\/local\/bin\/node", "node_modules\/next\/dist\/bin\/next", "start"\]/);
});

test("web context excludes local state and the PDF stage preserves package records", () => {
  const inputs = read("ops/web/Dockerfile.dockerignore").trim().split("\n");
  assert.equal(inputs[0], "**");
  assert.ok(inputs.includes("**/.env.*"));
  assert.ok(inputs.includes("**/node_modules"));
  assert.ok(!inputs.some(pattern => /^!(output|\.git|\.env)/.test(pattern)));
  const script = read("ops/web/ghostscript.sh");
  assert.match(script, /dpkg-query -s/);
  assert.match(script, /\/var\/lib\/dpkg\/status\.d/);
  assert.match(script, /copyright/);
  assert.match(script, /fc-cache/);
});
