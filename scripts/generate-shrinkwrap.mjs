#!/usr/bin/env node
// Writes npm-shrinkwrap.json: package-lock.json reduced to the production tree.
//
// The published tarball ships a shrinkwrap so that `npx` and registry installs
// get the exact tree CI tested instead of re-resolving semver ranges. A
// shrinkwrap copied verbatim from package-lock.json also names every
// development dependency, and Socket scores those too: the install scripts of
// @parcel/watcher and the eval in @babel/traverse, none of which reach a user,
// dragged the package score down.
//
// npm does the pruning itself — a lock-only install against a manifest without
// devDependencies drops the dev-only entries and keeps every other locked
// version. The result is compared against package-lock.json afterwards, because
// a pruned shrinkwrap that quietly moved a production version would defeat the
// point of shipping it. Generated at release time and never committed.
import { execSync } from "node:child_process";
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const cwd = process.cwd();

/** Aborts the release: a wrong shrinkwrap must never be published. */
function fail(message) {
  console.error(`generate-shrinkwrap: ${message}`);
  process.exit(1);
}

const manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
const source = JSON.parse(readFileSync(join(cwd, "package-lock.json"), "utf8"));

// Only what resolution needs. `overrides` are dropped because they may name
// development dependencies, which npm rejects once those are gone.
const pruned = { ...manifest };
for (const field of ["devDependencies", "overrides", "scripts", "packageManager"]) {
  delete pruned[field];
}

const work = mkdtempSync(join(tmpdir(), "shrinkwrap-"));
try {
  writeFileSync(join(work, "package.json"), JSON.stringify(pruned, null, 2));
  copyFileSync(join(cwd, "package-lock.json"), join(work, "package-lock.json"));
  try {
    execSync("npm install --package-lock-only --ignore-scripts --no-audit --no-fund", {
      cwd: work,
      stdio: ["ignore", "ignore", "pipe"],
      encoding: "utf8",
    });
  } catch (error) {
    fail(`npm could not prune the lockfile\n${String(error.stderr || error.message).trim()}`);
  }

  const result = JSON.parse(readFileSync(join(work, "package-lock.json"), "utf8"));
  const kept = Object.entries(result.packages ?? {}).filter(([path]) => path !== "");

  const moved = [];
  for (const [path, entry] of kept) {
    const original = source.packages?.[path];
    if (!original || original.version !== entry.version || original.integrity !== entry.integrity) {
      moved.push(`${path}@${entry.version}`);
    }
  }
  if (moved.length > 0) {
    fail(`pruning changed locked versions: ${moved.join(", ")}`);
  }

  const leakedDev = kept.filter(([, entry]) => entry.dev).map(([path]) => path);
  if (leakedDev.length > 0) {
    fail(`development entries survived pruning: ${leakedDev.join(", ")}`);
  }
  if (kept.length === 0) {
    fail("the pruned lockfile has no packages");
  }

  writeFileSync(join(cwd, "npm-shrinkwrap.json"), `${JSON.stringify(result, null, 2)}\n`);
  const total = Object.keys(source.packages ?? {}).length - 1;
  console.log(
    `generate-shrinkwrap: wrote npm-shrinkwrap.json — ${kept.length} production packages (${total - kept.length} development entries dropped)`,
  );
} finally {
  rmSync(work, { recursive: true, force: true });
}
