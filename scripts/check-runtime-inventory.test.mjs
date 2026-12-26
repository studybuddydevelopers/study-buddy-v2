import test from "node:test";
import assert from "node:assert/strict";
import { checkRuntimeInventory } from "./check-runtime-inventory.mjs";

const lock = { packages: {
  "": { engines: { node: "24.0.0" }, dependencies: { "@app/lib": "1" } },
  "node_modules/@app/lib": { version: "1" },
  "node_modules/@app/lib/node_modules/peer": { version: "2" },
  "node_modules/test-tool": { version: "3", dev: true },
} };
const app = ["@app/lib", "1"];
const verify = (packages, node = "v24.0.0") => checkRuntimeInventory({ node, packages }, lock);

test("checks nested packages and deduplicates identical versions", () => {
  assert.equal(verify([app, app, ["peer", "2"]]), 2);
});
test("rejects drift, dev tools, missing dependencies and malformed records", () => {
  for (const list of [[], [null], [["peer", "2"]], [app, ["test-tool", "3"]], [app, ["peer", "4"]]]) {
    assert.throws(() => verify(list));
  }
  assert.throws(() => verify([app], "v20.0.0"));
});
