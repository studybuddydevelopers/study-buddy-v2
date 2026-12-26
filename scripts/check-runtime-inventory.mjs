import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

// Input is a private, read-only snapshot of the application's node_modules.
// OS libraries, global tools and the generated Prisma client are checked separately.
export function checkRuntimeInventory(snapshot, lock) {
  const root = lock.packages[""];
  assert.equal(snapshot.node, "v" + root.engines.node, "Runtime version differs from the lockfile");
  const allowed = new Set();
  for (const [path, entry] of Object.entries(lock.packages)) {
    if (!path || entry.dev) continue;
    const name = entry.name ?? path.split("node_modules/").at(-1);
    allowed.add(name + "@" + entry.version);
  }
  const seen = new Set();
  assert.ok(Array.isArray(snapshot.packages) && snapshot.packages.length, "Empty inventory");
  for (const pair of snapshot.packages) {
    assert.ok(Array.isArray(pair) && pair.length === 2 && pair.every(x => typeof x === "string" && x.length));
    const key = pair.join("@");
    assert.ok(allowed.has(key), "Unexpected runtime package or version");
    seen.add(key);
  }
  for (const name of Object.keys(root.dependencies)) {
    const entry = lock.packages["node_modules/" + name];
    assert.ok(entry && seen.has((entry.name ?? name) + "@" + entry.version), "Missing runtime dependency");
  }
  return seen.size;
}

if (import.meta.main) {
  const lock = JSON.parse(readFileSync(new URL("../package-lock.json", import.meta.url), "utf8"));
  const snapshot = JSON.parse(readFileSync(process.argv[2], "utf8"));
  console.log(checkRuntimeInventory(snapshot, lock), "distinct runtime packages verified");
}
