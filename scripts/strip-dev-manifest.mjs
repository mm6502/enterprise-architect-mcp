#!/usr/bin/env node
// Removes development-only metadata from package.json before `npm publish`.
//
// Socket resolves a published package's devDependencies from their semver ranges
// on the day it scans, so the tarball's score tracks whatever jest, tsx and
// their transitive tree look like that day — install scripts, eval, AI-flagged
// test internals — none of which reach a user, because npm never installs a
// dependency's devDependencies. `overrides` is dropped with them: it only
// steers the development tree and names packages that are no longer declared.
//
// Run in the publish job only, after the release commit is made, so the
// repository keeps its full manifest and only the tarball carries the lean one.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const path = join(process.cwd(), "package.json");
const manifest = JSON.parse(readFileSync(path, "utf8"));

const removed = ["devDependencies", "overrides"].filter((field) => field in manifest);
for (const field of removed) delete manifest[field];

if (!manifest.dependencies || Object.keys(manifest.dependencies).length === 0) {
  console.error("strip-dev-manifest: refusing to publish a manifest with no dependencies");
  process.exit(1);
}

writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`strip-dev-manifest: removed ${removed.length ? removed.join(", ") : "nothing"} from package.json`);
