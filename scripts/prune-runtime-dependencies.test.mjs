import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { pruneRuntimeDependencies } from "./prune-runtime-dependencies.mjs";

for (const fails of [false, true]) {
  test("restores the original manifest after npm " + (fails ? "fails" : "succeeds"), (t) => {
    const dir = mkdtempSync(join(tmpdir(), "runtime-prune-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const file = join(dir, "package.json");
    const original = '{ "dependencies": {"app":"1"}, "devDependencies": {"tools":"1"} }\n';
    writeFileSync(file, original);
    let called = false;
    const invoke = () => pruneRuntimeDependencies(dir, (command, args, options) => {
      called = true;
      assert.equal(command, "npm");
      assert.ok(args.includes("--no-save") && args.includes("--ignore-scripts"));
      assert.equal(options.cwd, dir);
      assert.deepEqual(JSON.parse(readFileSync(file)), { dependencies: { app: "1" } });
      if (fails) throw new Error("synthetic npm failure");
    });
    if (fails) assert.throws(invoke, /synthetic npm failure/);
    else invoke();
    assert.ok(called);
    assert.equal(readFileSync(file, "utf8"), original);
  });
}
