// SPDX requires every SPDXID in a document to be unique, but npm derives the ID
// from name@version alone while emitting one record per physical path in the
// lockfile. The same version vendored at several nested paths therefore repeats
// under a single ID: content-type@2.1.0 shipped three times in the 3.1.0 SBOM,
// nested under body-parser, negotiator and type-is. Nothing downstream could
// tell whether those were one package or three.
//
// This module is CommonJS so the unit tests can require it from Jest's default
// CJS runtime, which cannot import an .mjs.

"use strict";

function describe(entry) {
  return `${entry.name}@${entry.versionInfo} (${entry.SPDXID})`;
}

/**
 * Rejects a collapse that would discard real information: repeats may differ
 * only in the path they were found at.
 */
function assertOnlyPathDiffers(first, other) {
  const keys = new Set([...Object.keys(first), ...Object.keys(other)]);
  for (const key of keys) {
    if (key === "packageFileName") continue;
    const a = JSON.stringify(first[key]);
    const b = JSON.stringify(other[key]);
    if (a !== b) {
      throw new Error(
        `${describe(first)} appears twice under one SPDXID but the records disagree on ` +
          `"${key}" (${a} vs ${b}); they are not the same package and cannot be merged`,
      );
    }
  }
}

/**
 * Collapses repeated records that share an SPDXID into one, dropping the path
 * that has become ambiguous. Throws when the repeats are not actually the same
 * package, so a genuine identity collision fails the release instead of losing
 * a package.
 */
function collapseDuplicateSpdxIds(packages) {
  const firstById = new Map();
  const collapsed = [];
  for (const entry of packages) {
    const first = firstById.get(entry.SPDXID);
    if (!first) {
      firstById.set(entry.SPDXID, entry);
      collapsed.push(entry);
      continue;
    }
    assertOnlyPathDiffers(first, entry);
    // One record can no longer name one path once several collapsed into it.
    delete first.packageFileName;
  }
  return collapsed;
}

/** Last line of defence: the emitted document must be valid SPDX. */
function duplicateSpdxIds(packages) {
  const seen = new Set();
  const duplicates = new Set();
  for (const entry of packages) {
    if (seen.has(entry.SPDXID)) duplicates.add(entry.SPDXID);
    seen.add(entry.SPDXID);
  }
  return [...duplicates];
}

module.exports = { collapseDuplicateSpdxIds, duplicateSpdxIds };
