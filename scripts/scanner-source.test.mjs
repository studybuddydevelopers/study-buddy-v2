import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

test("scanner source keeps the vendor entrypoint and a digest-pinned build", () => {
  const file = readFileSync(new URL("../ops/clamav/Dockerfile", import.meta.url), "utf8");
  assert.match(file, /^FROM clamav\/clamav@sha256:[a-f0-9]{64}$/m);
  assert.equal(file.match(/^FROM /gm)?.length, 1);
  assert.doesNotMatch(file, /^(?:CMD|ENTRYPOINT|ADD|COPY)\s/im);
  assert.match(file, /clamd --version/);
  assert.match(file, /freshclam --version/);
});
