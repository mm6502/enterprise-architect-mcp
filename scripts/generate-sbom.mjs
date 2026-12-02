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
import { execSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";

const cwd = process.cwd();

function run(command, { tolerateExit = false } = {}) {
  try {
    return execSync(command, { cwd, encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });
  } catch (error) {
    // `npm ls` exits non-zero when the tree has problems (ELSPROBLEMS) while still
    // writing a complete, valid tree to stdout. That is not a reason to refuse to
    // describe the dependencies, so its output is accepted regardless of exit code.
    const stdout = String(error.stdout ?? "");
    if (tolerateExit && stdout.trim()) return stdout;
    console.error(`generate-sbom: \`${command}\` failed`);
    console.error(String(error.stderr || error.message).trim());
    process.exit(1);
  }
}

/** Every name@version reachable from the production dependency tree. */
function productionDependencies() {
  const tree = JSON.parse(run("npm ls --omit=dev --json --all", { tolerateExit: true }));
  const keys = new Set();
  const walk = (node) => {
    for (const [name, child] of Object.entries(node.dependencies ?? {})) {
      // A peer dependency that is not installed has no version and therefore
      // contributes nothing to the package, so it is not part of the filter set.
      if (!child.version) continue;
      keys.add(`${name}@${child.version}`);
      if (child.dev) {
        console.error(`generate-sbom: unexpected dev dependency in the production tree: ${name}`);
        process.exit(1);
      }
      walk(child);
    }
  };
  walk(tree);
  return keys;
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

// A dependency the filter dropped while its parent survived would leave a
// relationship pointing at nothing; the filter above removes those, but a
// package that vanished entirely is worth reporting so a future npm change in
// classification is noticed rather than silently accepted.
const orphans = [...production].filter((key) => !kept.some((entry) => {
  return entry.versionInfo ? `${entry.name}@${entry.versionInfo}` === key : false;
}));
if (orphans.length > 0) {
  console.warn(
    `generate-sbom: ${orphans.length} production dependency(ies) had no SBOM entry: ${orphans.join(", ")}`,
  );
}

const outFile = join(cwd, "sbom.spdx.json");
writeFileSync(outFile, `${JSON.stringify(sbom, null, 2)}\n`);

console.log(
  `generate-sbom: wrote ${outFile} — ${kept.length} packages (${droppedBytes} development entries pruned)`,
);
