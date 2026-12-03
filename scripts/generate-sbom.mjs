#!/usr/bin/env node
// Writes sbom.spdx.json describing what the published tarball actually contains.
//
// Two npm behaviours make the obvious command wrong:
//
// 1. `npm sbom --omit=dev` misclassifies packages that are reachable from both a
//    production and a development dependency: it treats them as dev-only and
//    drops them. In this repo that silently removed cross-spawn and its whole
//    subtree, even though the MCP SDK depends on it in production. An SBOM that
//    hides a package is worse than no SBOM, so the full tree is generated and
//    pruned here against `npm ls --omit=dev` instead.
//
// 2. The output is not byte-stable: documentNamespace carries a random UUID and
//    creationInfo.created a timestamp. The file is generated at release time and
//    not committed, so nothing depends on that, but it is why a "regenerate and
//    diff" check cannot be used.
//
// 3. It emits one record per path in the lockfile but names each one by
//    name@version, so a package vendored at several nested paths repeats under a
//    single SPDXID — which SPDX 2.3 forbids. npm 10 (used by the release
//    workflows) does this; npm 11 deduplicates first, so the defect only appears
//    in CI and never in a local run. collapseDuplicateSpdxIds removes it.
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";

const { collapseDuplicateSpdxIds, duplicateSpdxIds } = createRequire(import.meta.url)(
  "./sbom-collapse.cjs",
);

const cwd = process.cwd();

/** Aborts the release: a wrong SBOM must never be published. */
function fail(message) {
  console.error(`generate-sbom: ${message}`);
  process.exit(1);
}

function run(command, { tolerateExit = false } = {}) {
  try {
    return execSync(command, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  } catch (error) {
    // `npm ls` exits non-zero when the tree has problems (ELSPROBLEMS) while still
    // writing a tree to stdout. The stdout is still worth parsing so the caller can
    // inspect `problems` itself and decide; accepting it blindly here would let an
    // incomplete tree through as if it were complete.
    const stdout = String(error.stdout ?? "");
    if (tolerateExit && stdout.trim()) return stdout;
    fail(`\`${command}\` failed\n${String(error.stderr || error.message).trim()}`);
  }
}

/**
 * Every name@version reachable from the production dependency tree.
 *
 * This is the one input that can silently shrink: with an incomplete
 * node_modules, `npm ls` still emits parseable JSON listing only what it could
 * resolve. A shrunken set here produces a plausible SBOM with missing packages,
 * so incompleteness is a hard failure rather than a warning.
 */
function productionDependencies() {
  const tree = JSON.parse(run("npm ls --omit=dev --json --all", { tolerateExit: true }));

  const problems = Array.isArray(tree.problems) ? tree.problems : [];
  if (problems.length > 0) {
    fail(`the production dependency tree is incomplete, so it cannot be described:\n  ${problems.join("\n  ")}`);
  }

  const keys = new Set();
  const walk = (node) => {
    for (const [name, child] of Object.entries(node.dependencies ?? {})) {
      // A peer dependency that is not installed has no version and therefore
      // contributes nothing to the package, so it is not part of the filter set.
      if (!child.version) continue;
      keys.add(`${name}@${child.version}`);
      walk(child);
    }
  };
  walk(tree);

  if (keys.size === 0) {
    fail("no production dependencies were resolved — run `npm ci` first");
  }
  return keys;
}

/**
 * `name@version` identities the lockfile marks dev-only, used to prove the prune
 * kept none.
 *
 * Identity, not name: one name can be installed at two versions, one dev-only and
 * one in production (dev `ajv@6` hoisted beside a production `ajv@8` nested under
 * its parent). Comparing names alone would reject the production copy and block
 * the release. The name comes from the segment after the last `node_modules/`, so
 * a nested path yields `ajv`, not `<parent>/node_modules/ajv`.
 */
function devOnlyIdentities() {
  const lock = JSON.parse(readFileSync(join(cwd, "npm-shrinkwrap.json"), "utf8"));
  const identities = new Set();
  const marker = "node_modules/";
  for (const [path, entry] of Object.entries(lock.packages ?? {})) {
    if (!path.startsWith(marker)) continue;
    if (entry.dev !== true) continue;
    const name = entry.name ?? path.slice(path.lastIndexOf(marker) + marker.length);
    identities.add(`${name}@${entry.version}`);
  }
  return identities;
}

const production = productionDependencies();
const sbom = JSON.parse(run("npm sbom --sbom-format spdx --package-lock-only"));

// The root package describes the artifact itself and is never a dependency of it.
const rootIds = new Set(sbom.documentDescribes ?? []);
const kept = sbom.packages.filter((entry) => {
  if (rootIds.has(entry.SPDXID)) return true;
  return entry.versionInfo ? production.has(`${entry.name}@${entry.versionInfo}`) : false;
});

const keptIds = new Set(kept.map((entry) => entry.SPDXID));
const droppedBytes = sbom.packages.length - kept.length;

sbom.packages = kept;
sbom.relationships = (sbom.relationships ?? []).filter((relation) => {
  const from = relation.spdxElementId?.startsWith("SPDXRef-DOCUMENT")
    ? true
    : keptIds.has(relation.spdxElementId);
  const to = keptIds.has(relation.relatedSpdxElement);
  return from && to;
});

// npm repeats a package once per path in the lockfile but names every repeat by
// name@version, so the document can carry one SPDXID several times. Collapse the
// repeats — they describe the same artifact — and refuse to collapse records that
// disagree on anything but their path.
let collapsedCount = 0;
try {
  const collapsed = collapseDuplicateSpdxIds(sbom.packages);
  collapsedCount = sbom.packages.length - collapsed.length;
  sbom.packages = collapsed;
} catch (error) {
  fail(error.message);
}

const duplicateIds = duplicateSpdxIds(sbom.packages);
if (duplicateIds.length > 0) {
  fail(`the SBOM repeats ${duplicateIds.join(", ")} — SPDX requires unique identifiers`);
}

// Every production dependency must have survived, and nothing dev-only may have.
// Both are checked rather than assumed: this is the property the file exists for.
const orphans = [...production].filter((key) => !sbom.packages.some((entry) => {
  return entry.versionInfo ? `${entry.name}@${entry.versionInfo}` === key : false;
}));
if (orphans.length > 0) {
  fail(`${orphans.length} production dependency(ies) had no SBOM entry: ${orphans.join(", ")}`);
}

const devOnly = devOnlyIdentities();
const leaked = sbom.packages
  .filter((entry) => !rootIds.has(entry.SPDXID))
  .map((entry) => `${entry.name}@${entry.versionInfo}`)
  // A production copy of the same identity is legitimate: only reject an entry
  // that is dev-only and not also reachable in production.
  .filter((identity) => devOnly.has(identity) && !production.has(identity));
if (leaked.length > 0) {
  fail(`development dependencies leaked into the SBOM: ${leaked.join(", ")}`);
}

// The SBOM's version comes from the manifest, so comparing it with package.json
// alone would be tautological. The invariant that actually breaks is the lockfile
// root disagreeing with the manifest: the release bump writes both, and the SBOM
// is built from the lockfile while the tarball's version comes from package.json.
const manifest = JSON.parse(readFileSync(join(cwd, "package.json"), "utf8"));
const lock = JSON.parse(readFileSync(join(cwd, "npm-shrinkwrap.json"), "utf8"));
const lockRoots = new Set([lock.version, lock.packages?.[""]?.version].filter(Boolean));
for (const lockVersion of lockRoots) {
  if (lockVersion !== manifest.version) {
    fail(`npm-shrinkwrap.json is at ${lockVersion} but package.json is at ${manifest.version} — run \`npm install --package-lock-only\` to reconcile them`);
  }
}

for (const spdxId of rootIds) {
  const root = sbom.packages.find((entry) => entry.SPDXID === spdxId);
  if (root && root.versionInfo !== manifest.version) {
    fail(`the SBOM describes ${root.name}@${root.versionInfo} but package.json is at ${manifest.version}`);
  }
}

const outFile = join(cwd, "sbom.spdx.json");
writeFileSync(outFile, `${JSON.stringify(sbom, null, 2)}\n`);

const collapsedNote = collapsedCount > 0 ? `, ${collapsedCount} repeated record(s) collapsed` : "";
console.log(
  `generate-sbom: wrote ${outFile} — ${sbom.packages.length} packages ` +
    `(${droppedBytes} development entries pruned${collapsedNote})`,
);
