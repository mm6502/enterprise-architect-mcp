---
title: "Pin @modelcontextprotocol/sdk, and the gate for moving it"
date: 2026-12-03
category: tooling-decisions
module: dependencies
problem_type: tooling_decision
component: mcp-sdk
severity: medium
applies_when:
  - Considering a bump of @modelcontextprotocol/sdk, or a migration to the v2 packages
  - Dependabot reports an advisory against the pinned SDK
  - The Socket score of a release changes
tags:
  - mcp-sdk
  - socket
  - supply-chain
  - dependabot
  - dependency-pinning
---

# Pin @modelcontextprotocol/sdk, and the gate for moving it

## Context

Socket's Supply Chain score for this package sat at 77-78 for every version from
2.1.0 to 3.1.1, which all declared `@modelcontextprotocol/sdk ^1.30.0`. Its alerts
come almost entirely from the SDK 1.x tree, not from our own code:

- `@modelcontextprotocol/sdk@1.32.2`: AI-detected potential security risk (confidence
  0.98, impact 0.78) and AI-detected code anomaly, both on the bundled
  `examples/server/elicitationUrlExample.js`.
- Transitive: `cross-spawn` (shell), `ajv` (eval), `express` (dynamic require),
  `@hono/node-server` 2.x, an unmaintained `depd`.

Comparison points, all from Socket and the npm registry:

- `azure-devops-mcp` (a sibling repository) pins the SDK to exactly `1.29.0` and
  scores 100, despite far more alerts and known CVEs in its tree.
- `@modelcontextprotocol/server-memory` and `server-filesystem` score 100. They use
  the SDK v2 packages (`@modelcontextprotocol/server` and `/node`), which have none
  of the express / ajv / cross-spawn tree.
- Ranges re-resolve at scan time, so the tree Socket scores is the newest one
  allowed by `^1.30.0`, not the one in `package-lock.json`.

Two detours that did not help, kept here so nobody repeats them:

- Publishing `npm-shrinkwrap.json` (3.1.2-rc.1 and rc.2). Socket raises a
  High-severity "Shrinkwrap" alert for any package that ships one, and the scores
  fell to 74 and 72. Pruning the shrinkwrap to the production tree did not matter.
- Stripping `devDependencies` from the published manifest was prepared and dropped:
  rc.2's alerts show Socket already reads only the production tree.

## Decision

`@modelcontextprotocol/sdk` is pinned to the exact version `1.29.0`, and
`.github/dependabot.yml` ignores it, so no weekly PR moves it unnoticed.

Pinning is a trade, not a free win. SDK 1.29.0 carries six published advisories
(GHSA-f897-62hf-6gxq, -46jr-4wx8-v453, -rvq5-wwqv-78pq, -22jm-h49p-29qw,
-6prh-2h8m-c8cw, -6qxp-vccf-f47h). All concern HTTP transports and handlers,
bearer-token auth, the OAuth client, cross-origin redirects of the HTTP client, or
experimental tasks. This server uses only `McpServer`, `StdioServerTransport` and
a few types, so none of that code runs. Dependabot will still list them; dismiss
each with the reason "vulnerable code is not used" and a link to this file.

The pin also holds `@hono/node-server` on 1.x (the SDK asks for `^1.19.9`), which
`npm audit` flags as GHSA-rmxm-3fg6-px4f (`serveStatic` path decoding). We never
serve static files, so it is dismissed the same way; it cannot be fixed without
moving the SDK.

## The gate for moving the SDK

Move the pin when **either** gate opens. A security gate overrides everything.

1. **Security gate (move immediately).** An advisory, or a change in how the server
   is hosted, makes code we do run affect us: anything in the stdio path
   (`McpServer`, `StdioServerTransport`, request handling, schema validation), or the
   server starting to expose an HTTP transport, OAuth or tasks. Check the SDK's
   advisories at each release and whenever Dependabot raises an alert.
2. **Score gate.** A target version is known to be clean on Socket: open its package
   page and confirm it no longer carries the AI-detected alerts, and that nothing
   worse replaced them. Preferred target: the v2 packages.

### Preferred path: SDK v2

`@modelcontextprotocol/server` (2.4.0 at the time of writing) depends only on `zod`
and `@modelcontextprotocol/core`, needs Node 20 or newer, and is what the
reference servers moved to. `@modelcontextprotocol/server-legacy` exists as a
compatibility layer for v1 code. Our SDK surface is small (the imports in
`src/index.ts`, `src/model-session.ts`, `src/tools.ts` and `src/tools/*.ts`), which
makes a spike cheap:

1. Branch; replace the imports; find where the stdio transport lives and how
   `registerTool` / schemas changed.
2. `npm run build`, `npm test` (382 tests) and `npm run eval:run` must pass unchanged;
   tool descriptions and response shapes are the contract (see the release process
   doc for what counts as a minor or major bump).
3. Publish a prerelease to the `next` dist-tag, wait for Socket to finish scanning
   (it fills in over hours), then compare against the baseline below.
4. Only then release to `latest`. A change of SDK major is at least a minor bump of
   this package.

### Bumping within 1.x

Exact version, never a range. Before merging: read the SDK's advisories and the
version's Socket page, run build, test and eval, ship a prerelease to `next`, compare
the score to the baseline, then release.

## Baseline scores

| Version | Score | Notes |
|---|---|---|
| 3.1.1 | 78 | SDK `^1.30.0`, no shrinkwrap |
| 3.1.2-rc.1 | 74 | full shrinkwrap |
| 3.1.2-rc.2 | 72 | production-only shrinkwrap |

Socket scans progressively, so a score read minutes after publishing can still move;
compare scores that have settled.
