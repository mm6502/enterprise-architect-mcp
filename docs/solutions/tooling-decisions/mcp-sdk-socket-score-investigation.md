---
title: "Socket Supply Chain score: set by package metrics, not by the dependency tree"
date: 2026-12-03
category: tooling-decisions
module: dependencies
problem_type: tooling_decision
component: mcp-sdk
severity: medium
applies_when:
  - Tempted to pin, override or shrinkwrap dependencies to raise the Socket score
  - Comparing this package's Socket score with another package's
  - Reading a Socket score that has just changed
tags:
  - socket
  - supply-chain
  - dependency-pinning
  - shrinkwrap
  - mcp-sdk
---

# Socket Supply Chain score: set by package metrics, not by the dependency tree

## Conclusion

The Supply Chain score of 78 is what Socket gives a small, rarely downloaded package
with **no supply-chain alert of its own**. It is not caused by any alert in the
dependency tree, and nothing in the code or the packaging raises it. Only the one
thing that is an alert on the package itself, a published `npm-shrinkwrap.json`,
moved it, and that moved it down.

Socket's documented Supply Chain metrics are the package's own alerts by severity,
**Download Count** (the heaviest weight, normalized as 1 − e^(−x/10000), so close to 0
for tens or hundreds of weekly downloads) and dependency counts, raised to an exponent
γ that softens penalties for larger and more popular packages
([Package Scores](https://docs.socket.dev/docs/package-scores)). Socket does not
publish the exact inputs, so the download-count attribution is inferred, but it is
the only remaining input and it fits every measurement below.

## Evidence

Read through Socket's API (`POST /v0/orgs/<org>/purl?alerts=true`, scope
`packages:list`) on 2026-12-03. The `alerts` there are the package's **own** alerts;
the website's Alerts tab lists the whole dependency tree.

| Package | supplyChain | Own alerts |
|---|---|---|
| `enterprise-architect-mcp@3.1.1` | 0.78 | `nonpermissiveLicense` (low, license) only |
| `enterprise-architect-mcp@3.1.2-rc.4` | 0.78 | same; tree no longer has the obfuscated `object-inspect` |
| `@mm6502/azure-devops-mcp@1.0.2`, unanalyzed | 1.00 | none — `size: 0`, no license field |
| `@mm6502/azure-devops-mcp@1.0.2`, after `poll=true` | 0.74 | `shrinkwrap` (high), `unpopularPackage`, `urlStrings` ×2 |
| `object-inspect@1.14.0` / `1.13.4` | 0.91 / 0.99 | `obfuscatedFile` (high) / `urlStrings` |
| `express@5.3.0` | 0.97 | network, env, filesystem, dynamic require |

- **The comparison that started this was invalid.** `azure-devops-mcp`'s 100 was the
  score of a package Socket had not analyzed yet. Analyzed, it scores 0.74 with the
  same shrinkwrap alert our rc.1 and rc.2 had (74, 72). The 100 seen briefly on
  3.1.0 was the same unanalyzed state.
- **Tree alerts do not count.** rc.4 dropped the obfuscated `object-inspect` from the
  tree and kept 0.78; rc.3 added High and Medium CVEs to the tree and kept 78.
- **Popular packages stay high with alerts** (`express` 0.97, `object-inspect` 0.99),
  consistent with download count and γ dominating.

## Experiments, all on 2026-12-03

| Version | Change | Supply Chain |
|---|---|---|
| 3.1.1 | baseline: SDK `^1.30.0`, no shrinkwrap | 78 |
| 3.1.2-rc.1 | + `npm-shrinkwrap.json`, full tree | 74 |
| 3.1.2-rc.2 | + shrinkwrap pruned to the production tree | 72 |
| 3.1.2-rc.3 | no shrinkwrap, SDK pinned to exactly 1.29.0 | 78 |
| 3.1.2-rc.4 | direct `object-inspect ~1.13.4` to drop the obfuscated 1.14.0 | 78 |

What each one ruled out:

- **Shrinkwrap:** Socket raises a High-severity alert on any package that ships one.
  It is the only change that moved the score, and it moved it down.
- **SDK pin to 1.29.0:** no score change, and it added a High CVE
  (GHSA-46jr-4wx8-v453) and a Medium one on `@hono/node-server` 1.x
  (GHSA-rmxm-3fg6-px4f). Reverted.
- **`object-inspect` hold:** a fresh resolve picks 1.14.0 through the SDK →
  `express` → `qs` → `side-channel` chain, and Socket flags its generated
  `stringWidthRanges.js` as obfuscated code (a false positive by its own AI note).
  Holding 1.13.4 removed the alert from the tree and left the score at 78. Removed
  again, so `object-inspect` receives updates like any other transitive dependency.
- **Stripping `devDependencies` from the published manifest:** prepared, dropped;
  rc.2 showed Socket reads only the production tree.

The prereleases were unpublished from npm; their git tags remain so each state can be
inspected or diffed:

| Tag | Commit | State |
|---|---|---|
| `v3.1.2-rc.1` | `525a463` | full `npm-shrinkwrap.json` |
| `v3.1.2-rc.2` | `324cd5b` | shrinkwrap pruned to the production tree |
| `v3.1.2-rc.3` | `e210cea` | SDK pinned to 1.29.0, no shrinkwrap |
| `v3.1.2-rc.4` | `e3ccd4a` | `object-inspect ~1.13.4` hold |

## Guidance

- Do not ship `npm-shrinkwrap.json`; `package-lock.json` stays committed and
  unpublished.
- Do not pin, override or hold dependencies to silence Socket's tree alerts. They do
  not count toward this package's score, and a hold blocks the dependency's fixes.
  Keep `@modelcontextprotocol/sdk` at or above `1.32.0`, the first release with the
  fixes for the HTTP, OAuth, auth and tasks advisories.
- Compare scores only between packages Socket has actually analyzed. A score of
  exactly 100 with no own alerts, `size: 0` or no license in the API response means
  not analyzed yet; `poll=true` on the PURL endpoint waits for the analysis.
- Read scores through the API in one batched call rather than the website, which
  rate-limits repeated page loads.
- A move to the SDK v2 packages (`@modelcontextprotocol/server`) is a maintenance
  question, not a score fix; it would not change download count.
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
