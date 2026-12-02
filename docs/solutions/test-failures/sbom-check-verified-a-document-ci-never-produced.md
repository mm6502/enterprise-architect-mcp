---
title: "An SBOM check validated a document CI never produced"
date: 2026-12-02
category: test-failures
module: release
problem_type: test_failure
component: release_pipeline
severity: high
applies_when:
  - "A generator's output depends on the npm major that runs it"
  - "A check passes locally but the artifact is built in CI"
  - "A document must satisfy an external spec (SPDX, SARIF, SBOM formats)"
  - "A comparison keys on a package name where it needs a name@version identity"
tags:
  - sbom
  - spdx
  - release
  - verification
  - npm
---

# An SBOM check validated a document CI never produced

## Context

The 3.1.0 release added `scripts/generate-sbom.mjs`: it generates the SBOM, prunes development packages, and hard-fails on five invariants so a wrong document cannot be published. The gate was written carefully and every invariant was exercised locally. It still let a spec-invalid SBOM ship.

The published `3.1.0` tarball's `sbom.spdx.json` contains **three package records sharing one SPDXID**, `SPDXRef-Package-content-type-2.1.0` — nested under `body-parser`, `negotiator` and `type-is`. SPDX 2.3 requires every SPDXID in a document to be unique, so the file was invalid. It was found only when the tarball was downloaded and inspected directly, a week after release, in answer to the question "is there any drift in the SBOM between versions?".

Three independent causes stacked up, and each one hid the next.

**The generator ran on a different npm major than the validator.** The release workflows pin Node 22, which ships npm 10; the development machine runs Node 26 with npm 11. `npm sbom --package-lock-only` emits **one record per path in the lockfile** under npm 10, but npm 11 deduplicates by name@version before writing. The lockfile genuinely holds four paths for `content-type` (one hoisted `1.0.5`, three nested `2.1.0`), so the same document was 119 records in CI and 117 locally. Every check was tuned against the shape the local run produced, which the release never produces.

Nothing compared the two. Both runs printed a package count, and neither count was asserted against anything.

**The dev-only leak check compared names instead of identities.** `devOnlyNames()` matched on the bare package name, so a production `ajv@8` hoisted beside a dev-only `ajv@6` was rejected and the release blocked — a false positive that would have appeared the first time a dev and production copy of one name coexisted at different versions.

**That same function silently lost names.** It derived the name as `path.slice("node_modules/".length)`, correct only for top-level entries. For a nested package it produced `eslint/node_modules/ajv` rather than `ajv`. 31 of the 369 dev-only entries in the lockfile were registered under such paths, so the check was blind to all of them: a nested dev package reaching the SBOM would not have been flagged. This false negative is what let the false positive go unnoticed — the two faults masked each other on the current tree.

## Guidance

### A validator has to run against the artifact the release actually produces

"It passes locally" describes a different input, not the same input. When a tool's output depends on the toolchain version, the local run is a *simulation*, and an unverified simulation. Pin the version that defines the artifact, or reproduce the differing behaviour deliberately before trusting the local pass.

Reproducing it cost one small shim: a fake `npm` on `PATH` that delegated to the real one and re-emitted the `sbom` output with the duplicate records npm 10 would produce. Under it the old generator exited 0 having written three duplicate SPDXIDs; the fixed one exited 0 having written none. That is a red/green pair on the real failure mode, which no amount of local green runs could give.

### Comparison keys must be identities, not labels

A package is `name@version`, a file is a path plus a hash, a container image is a repository plus a digest. Comparing on the human-readable half alone produces both false positives and false negatives at once, and the pair can cancel out. When writing a set-membership check over parsed data, build the key from every field that distinguishes two entries, and derive each field from the segment that actually carries it — after the *last* delimiter, not the first.

### Assert the property, then assert that the property holds for the emitted file

The generator checked for orphans and leaks but never for the one thing an SPDX document must satisfy: unique identifiers. The invariant was one line away from the invariants already being checked, and it is the only one an outside consumer would reject the file for. When a format has a schema, at least one check should test the schema's own hard requirements.

### Inspect the published artifact, not just the pipeline that produced it

The release workflow asserted that the tarball contained an SBOM and that its version matched `package.json`. Both were true. Neither says the SBOM is *valid*. Downloading the tarball and reading the document took one command and found, immediately, what the pipeline could not: `npm pack`, extract, count SPDXIDs. Do this once per release for anything the package publishes as a machine-readable artifact.

## Related

- `docs/solutions/conventions/repair-verification-signals-dont-work-around-them.md` — the same failure in a different costume: a signal that had gone quiet, answered by routing around it.
- `docs/solutions/conventions/release-process.md` — when a change like this is a patch and when it is a minor.
