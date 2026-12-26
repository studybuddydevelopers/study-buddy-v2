import { existsSync, readFileSync } from "node:fs";
import { dirname, extname, normalize, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { STAGE41_CAPABILITY_BEHAVIOR_FILE_PATHS } from "./stage41-behavior";

const ROOT = process.cwd();
const manifest = new Set<string>(STAGE41_CAPABILITY_BEHAVIOR_FILE_PATHS);
const runtimePrefixes = [
  "lib/ai/chat/",
  "lib/ai/embeddings/",
  "lib/ai/grounding/",
  "lib/resources/retrieval/",
];
const establishedNonCapabilityBoundary = new Set([
  "lib/ai/chat/errors.ts",
  "lib/ai/chat/fake-provider.ts",
  "lib/ai/embeddings/errors.ts",
  "lib/ai/embeddings/fake-provider.ts",
  "lib/ai/grounding/classification.ts",
  "lib/ai/grounding/grounded-generation-service.ts",
  "lib/ai/grounding/pipelines/legacy-grounding-pipeline.ts",
  "lib/resources/retrieval/errors.ts",
]);

function resolveRuntimeImport(from: string, specifier: string) {
  const base = normalize(resolve(ROOT, dirname(from), specifier));
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, resolve(base, "index.ts")]) {
    if (!existsSync(candidate) || ![".ts", ".tsx"].includes(extname(candidate))) continue;
    return normalize(candidate).slice(normalize(ROOT).length + 1);
  }
  return undefined;
}

describe("Stage 4.1 behavior identity surface", () => {
  it("includes every local runtime dependency reachable from the canonical surface", () => {
    const pending = [...manifest];
    const visited = new Set<string>();
    const missing = new Set<string>();

    while (pending.length > 0) {
      const file = pending.pop()!;
      if (visited.has(file)) continue;
      visited.add(file);
      const source = readFileSync(resolve(ROOT, file), "utf8");
      for (const match of source.matchAll(/(?:from\s+|import\s*)["'](\.[^"']+)["']/g)) {
        const dependency = resolveRuntimeImport(file, match[1]!);
        if (!dependency || !runtimePrefixes.some((prefix) => dependency.startsWith(prefix))) continue;
        if (/\.(?:test|spec)\.[^.]+$/.test(dependency) || dependency.includes("/evaluation/")) continue;
        if (!manifest.has(dependency) && !establishedNonCapabilityBoundary.has(dependency)) {
          missing.add(dependency);
        }
      }
    }

    expect([...missing].sort()).toEqual([]);
    expect(manifest.has("lib/ai/grounding/calculation/calculation-readiness.ts")).toBe(true);
    expect(manifest.has("lib/ai/grounding/evidence.ts")).toBe(true);
    expect(manifest.has("lib/ai/grounding/pipelines/answer-key-scope.ts")).toBe(true);
  });
});
