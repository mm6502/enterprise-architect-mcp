---
title: "Socket score investigation: the SDK pin and the shrinkwrap did not help"
date: 2026-12-03
category: tooling-decisions
module: dependencies
problem_type: tooling_decision
component: mcp-sdk
severity: medium
applies_when:
  - Tempted to pin @modelcontextprotocol/sdk or to publish npm-shrinkwrap.json to raise the Socket score
  - Planning a move to the SDK v2 packages
  - Reading a Socket score that has just changed
tags:
  - mcp-sdk
  - socket
  - supply-chain
  - dependency-pinning
  - shrinkwrap
---

# Socket score investigation: the SDK pin and the shrinkwrap did not help

## Context

Socket's Supply Chain score for this package was 77-78 for every version from 2.1.0
to 3.1.1, all of which declared `@modelcontextprotocol/sdk ^1.30.0`. Its alerts are
almost all in the SDK 1.x tree, not in our own code: AI-detected risk and anomaly on the
SDK's bundled `examples/server/elicitationUrlExample.js`, `cross-spawn` (shell),
`ajv` (eval), `express` (dynamic require), `@hono/node-server`, an unmaintained `depd`,
and, since 2026-12-03, `object-inspect@1.14.0` flagged as obfuscated.

Two sibling observations made it look fixable: `azure-devops-mcp` pins the SDK to
exactly 1.29.0 and ships a shrinkwrap and scores 100 despite more alerts and known
CVEs, and the reference servers built on the SDK v2 packages score 100 too. Three
experiments followed. Measured scores, read after Socket had settled:

| Version | Change | Score |
|---|---|---|
| 3.1.1 | baseline: SDK `^1.30.0`, no shrinkwrap | 78 |
| 3.1.2-rc.1 | + `npm-shrinkwrap.json` with the full tree | 74 |
| 3.1.2-rc.2 | + shrinkwrap pruned to the production tree | 72 |
| 3.1.2-rc.3 | no shrinkwrap, SDK pinned to exactly 1.29.0 | 78 |

## What the experiments showed

- **Do not publish `npm-shrinkwrap.json`.** Socket raises a High-severity "Shrinkwrap"
  alert for any package that ships one. Pruning it to production entries did not
  matter. (`azure-devops-mcp` ships one too and the alert is not shown there; the
  reason is unknown, so it is not evidence that it is safe here.) The score came back
  to 78 the moment it was removed.
- **Pinning the SDK to 1.29.0 changes nothing for the score** and makes the security
  picture worse: Socket adds a High CVE (GHSA-46jr-4wx8-v453, memory exhaustion over
  HTTP; patched in 1.32.0) and keeps `@hono/node-server` on 1.x with a Medium CVE
  (GHSA-rmxm-3fg6-px4f). Both concern HTTP code a stdio server does not run, but a
  scanner still counts them. The AI-detected alert on the SDK's example code is on
  1.29.0 as well (detected 2026-07-31), so it is not specific to newer versions.
  The pin was reverted.
- **Stripping `devDependencies` from the published manifest was prepared and dropped**:
  rc.2's alerts already showed Socket reads only the production tree.
- **Scores move while Socket scans.** AI and dependency analysis fill in over hours,
  and a reading taken minutes after publishing is not final. Compare settled scores.

So the 78 ceiling does not come from the SDK 1.x *version*, and nothing cheap lowers
it. What is untried is leaving SDK 1.x altogether.

The three prereleases were unpublished from npm, but their git tags are kept so each
experiment can be inspected or diffed against `main` later:

| Tag | Commit | State |
|---|---|---|
| `v3.1.2-rc.1` | `525a463` | full `npm-shrinkwrap.json` |
| `v3.1.2-rc.2` | `324cd5b` | shrinkwrap pruned to the production tree |
| `v3.1.2-rc.3` | `e210cea` | SDK pinned to 1.29.0, no shrinkwrap |

## Guidance

- Keep `@modelcontextprotocol/sdk` on a range at or above `1.32.0`, the first release
  with the fixes for the HTTP, OAuth, auth and tasks advisories. Dependabot manages it.
- Do not ship `npm-shrinkwrap.json`; `package-lock.json` stays committed and unpublished.
- To raise the score further, spike the SDK v2 packages:
  `@modelcontextprotocol/server` (2.4.0 at the time of writing) depends only on `zod`
  and `@modelcontextprotocol/core` and needs Node 20 or newer;
  `@modelcontextprotocol/server-legacy` is a compatibility layer for v1 code. The
  reference servers that score 100 use these packages and have none of the
  express / ajv / cross-spawn tree.

### Gate for the v2 migration

Do it when a spike meets all of these:

1. `npm run build`, `npm test` (382 tests) and `npm run eval:run` pass with no change to
   tool descriptions or response shapes (the contract; see the release process doc).
2. A prerelease on the `next` dist-tag has been scanned by Socket, and the settled score
   is above the 78 baseline. Without a measurable gain the migration is not worth the
   churn on its own, though it may still be right for maintenance reasons.
3. The stdio transport and error codes the server uses exist in the v2 packages, with no
   HTTP code pulled in for a stdio-only server.

A change of SDK major is at least a minor bump of this package.

Our SDK surface is small: the imports in `src/index.ts`, `src/model-session.ts`,
`src/tools.ts` and `src/tools/*.ts` (`McpServer`, `StdioServerTransport`, `ErrorCode`,
`ToolAnnotations`).

## Appendix: alerts seen per experiment

Recorded because Socket's pages for unpublished versions go away. All read from the
package's Alerts tab.

- **3.1.1 (78).** Prod tree only, versions resolved on the day: optimized-override
  suggestions (8 packages, e.g. `es-define-property`), `ajv` eval, `@hono/node-server`
  network, `cross-spawn` shell, AI-detected risk and anomaly on the SDK example code, and
  informational ones across the tree (unmaintained x23, new author x12, env, filesystem,
  URL strings, debug, dynamic require, minified).
- **rc.1 (74), full shrinkwrap.** Everything above plus the Shrinkwrap alert (High) and
  the development tree: `@parcel/watcher` (install script, native code, shell),
  `@babel/traverse` (eval), `es-module-lexer` (potential vulnerability, minified),
  `hashery` (AI-detected possible typosquat), `@jest/snapshot-utils` (AI-detected risk,
  `new Function` on snapshot files), unmaintained `@babel/plugin-syntax-*`.
- **rc.2 (72), shrinkwrap pruned to production.** The development alerts disappeared;
  `express` showed 5.2.1, the locked version, so Socket does read a shrinkwrap. New:
  `fast-xml-builder` minified code, `depd` unmaintained, `accepts` new author.
- **rc.3 (78), SDK 1.29.0, no shrinkwrap.** Added High CVE-2026-111768
  (GHSA-46jr-4wx8-v453, HTTP memory exhaustion in the SDK) and Medium CVE-2026-118663
  (GHSA-rmxm-3fg6-px4f, `@hono/node-server` `serveStatic`); the SDK's AI-detected risk
  (detected 2026-07-31 on 1.29.0, impact 0.73) stayed; `object-inspect@1.14.0` was
  flagged as obfuscated code (a `stringWidthRanges.js` token table, no behaviour). A
  fresh resolve without a lockfile picks `object-inspect` 1.14.0 where the committed
  lockfile has 1.13.4.

Per-package scores for the resolved tree (badges, not alerts): the packages carrying
the optimized-override suggestion (`es-define-property`, `gopd`, `has-symbols`,
`function-bind`, `object-assign`, `safer-buffer`, `side-channel`) score 67, and
`object-inspect@1.14.0` scores 92. The root of the SDK, `express` and the rest sit at
97-100, so no single dependency explains the 78.
