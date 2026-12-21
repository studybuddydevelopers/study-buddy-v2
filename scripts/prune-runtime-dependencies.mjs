import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Run only in the disposable build layer. npm can otherwise retain development
// tools that also satisfy optional peers of a production dependency.
export function pruneRuntimeDependencies(directory, run = execFileSync) {
  const path = join(directory, "package.json");
  const original = readFileSync(path);
  const manifest = JSON.parse(original);
  delete manifest.devDependencies;

  const env = { ...process.env };
  for (const key of Object.keys(env)) {
    if (/^npm_config_(include|production)$/i.test(key)) delete env[key];
  }

  try {
    writeFileSync(path, JSON.stringify(manifest));
    run("npm", ["prune", "--omit=dev", "--no-save", "--ignore-scripts", "--no-audit", "--no-fund"], {
      cwd: directory,
      env,
      stdio: "inherit",
    });
  } finally {
    writeFileSync(path, original);
  }
}

if (import.meta.main) pruneRuntimeDependencies(process.cwd());
