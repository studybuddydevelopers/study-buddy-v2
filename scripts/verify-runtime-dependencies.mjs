import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PrismaClient } from "@prisma/client";

const { packages } = JSON.parse(readFileSync("package-lock.json", "utf8"));
for (const [path, entry] of Object.entries(packages)) {
  if (entry.dev) {
    assert.ok(!existsSync(join(path, "package.json")), "Development package retained at " + path);
  }
}

for (const name of Object.keys(packages[""].dependencies)) {
  assert.ok(existsSync(join("node_modules", name, "package.json")), "Missing " + name);
}

// Constructing the generated client and importing the guarded jobs requires no database.
const client = new PrismaClient();
await client.$disconnect();
await import("next");
await import("./run-account-lifecycle-cron.mjs");
await import("./run-security-operations-report.mjs");
console.log("Production dependencies, Next.js, Prisma and scheduled modules verified.");
