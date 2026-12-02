---
title: Socket Supply Chain and Maintenance Scores - Plan
type: chore
date: 2026-12-02
artifact_contract: ce-unified-plan/v1
product_contract_source: ce-plan-bootstrap
execution: code
---

# Socket Supply Chain and Maintenance Scores - Plan

## Goal Capsule

- **Objective:** Raise the Socket.dev Supply Chain Security (77) and Maintenance (89) scores through repo-level packaging, governance, and automation signals, without changing runtime code or dependencies and without monetization or added maintainers.
- **Means:** Ship an SPDX SBOM on every release; add a security policy, dependency-update automation, and governance files; pin the package-manager version.
- **Authority:** session-settled — no `funding` field (user chose not to monetize); no second maintainer (user chose to keep it personal); the Socket GitHub App is out of scope (it requires a GitHub organization, which would force a repo transfer and a new MCP registry identity).
- **Stop conditions:** U1–U5 land with CI green.

---

## Product Contract

### Summary

The plan targets repo-level changes that raise Socket's Supply Chain Security and Maintenance scores: an SBOM on release, a security policy, automated dependency updates, governance files, and a pinned package manager.

### Problem Frame

The package already has SLSA provenance and publish attestations, no dependency install scripts, and a committed lockfile, yet Socket rates Supply Chain Security at 77 and Maintenance at 89. Socket does not document its scoring inputs, so the units below are the strongest candidate signals, not a guaranteed score mapping: a shipped SBOM, a security-reporting policy, dependency-update automation, governance files, and a declared package-manager version. Score movement is verified externally on Socket's page after re-scan, not from within the repo. Maintenance also reflects a single maintainer and project age, which this plan leaves out of scope.

### Requirements

**Supply chain**

- R1. Every published npm release carries a generated SPDX SBOM alongside its existing provenance.
- R2. The repo exposes a security-reporting policy.
- R3. Dependency updates are automated by a scheduled bot.

**Maintenance**

- R5. The repo ships contributor, conduct, and ownership governance files.
- R6. The package declares its exact package-manager version.

### Success Criteria

- The next release's tarball contains an SBOM file, and Socket's package page shows an SBOM on its next re-scan.
- The repo contains the security policy, dependency-update config, and governance files.
- Dependabot is enabled and its weekly scan is scheduled.
- CI stays green on main after every unit.
- Socket's package page shows an improved Supply Chain Security or Maintenance score on its next re-scan after the release (verified externally, not in CI).

### Scope Boundaries

- **Outside scope (session-settled):** a `funding` field (not monetizing); a second maintainer (kept personal); any change to runtime code, `src/`, or dependencies.
- **Outside scope (discovered during execution):** the Socket GitHub App. It installs only on a GitHub **organization**, so a personal-account repo cannot use it without a transfer — which would change the repository URL, break the npm provenance `repository` match, and require a new MCP registry identity (`io.github.mm6502/...` cannot be migrated). The app does not affect the two scores this plan targets, so the cost is not justified.

---

## Planning Contract

### Key Technical Decisions

- KTD1. **SBOM format is SPDX.** Chosen over CycloneDX: npm's native default, simplest to generate and review. CycloneDX is the fallback if Socket's detection prefers it.
- KTD2. **The SBOM is generated in the release pipeline and shipped in the tarball and repo.** Chosen over a registry attestation: `npm publish` has no SBOM flag, so the reliable path is `npm sbom` plus shipping the file.
- KTD3. **packageManager pinned to npm@11.19.1.** Chosen over "latest": it matches the release workflow's publish job npm pin (the OIDC publish step). The `gates` job builds with Node 22's bundled npm 10, which already supports `npm sbom`.
- KTD4. **Dependabot uses a weekly grouped update.** Chosen over per-dependency ungrouped PRs: fewer PRs and less noise for a solo maintainer.

### Sources

- npm CLI `npm-sbom` docs (v10+) — SBOM is generated with the `npm sbom` command (`sbom-format` `spdx`/`cyclonedx`), not a `npm publish` flag; the command exists in the `gates` job's bundled npm 10.
- npm CLI `publish` command source and v11 `npm-publish` docs — confirm `npm publish` has no SBOM parameter; provenance is the only attestation it attaches.
- npm "Generating provenance statements" — the package already satisfies this; the SBOM is the remaining supply-chain gap.

### Risks

- Socket does not document its scoring inputs, so the governance/maintenance signals are best-effort candidates; score movement is only observable after a release and a re-scan, never from within CI.
- Socket does not document how it detects an SBOM. Validate the SPDX format against Socket's requirements before the first release — a format or filename switch is irreversible for the consumed version and requires a fresh release under a new version.

---

## Implementation Units

### U1. Ship an SBOM on every release

- **Goal:** Every release generates and ships an SPDX SBOM.
- **Requirements:** R1
- **Dependencies:** none
- **Files:** `.github/workflows/release.yml`, `package.json`, `sbom.spdx.json`
- **Approach:**
  1. Add a step to the release workflow's `gates` job, after `npm ci`, that writes `sbom.spdx.json` via the `npm sbom` command with SPDX format and dev dependencies omitted.
  2. Add the file to the `files` array in `package.json`, to the gates job's artifact-upload path list, to the publish job's overlay-clean step, and to the publish job's commit set.
  3. Regenerate and commit the file on each release, and land an initial generated copy with this unit.
- **Execution note:** This is packaging/config; prove it with `npm pack --dry-run` listing the SBOM rather than unit tests.
- **Patterns to follow:** the existing provenance setup in `.github/workflows/release.yml` (OIDC + attestations already publish successfully).
- **Test scenarios:**
  - Happy path: the release flow writes `sbom.spdx.json`, and `npm pack --dry-run` lists it in the tarball.
  - Edge case: a prerelease (`next` dist-tag) still generates the SBOM — the step is not conditional on the tag.
  - Error path: if SBOM generation fails, the release gate fails before `npm publish`.
- **Verification:** `npm pack --dry-run` lists the SBOM; the next published tarball contains it; Socket's package page reflects an SBOM on re-scan.

### U2. Add a security policy

- **Goal:** Give reporters a clear vulnerability-reporting path.
- **Requirements:** R2
- **Dependencies:** none
- **Files:** `SECURITY.md`
- **Approach:** Write a short policy pointing reporters to GitHub private security advisories, stating supported versions and expected response time.
- **Test expectation:** none — documentation only.

### U3. Enable Dependabot

- **Goal:** Automate dependency updates.
- **Requirements:** R3
- **Dependencies:** none
- **Files:** `.github/dependabot.yml`
- **Approach:** Configure the `npm` ecosystem with a weekly schedule, grouped updates, and a versioning strategy that bumps semver ranges.
- **Test expectation:** none — CI config; verification is Dependabot being enabled and its weekly scan scheduled.

### U4. Add governance files

- **Goal:** Ship contributor, conduct, and ownership files.
- **Requirements:** R5
- **Dependencies:** none
- **Files:** `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.github/CODEOWNERS`
- **Approach:** `CONTRIBUTING.md` documents the dev loop (`npm ci`, `npm test`, `npm run build`); `CODE_OF_CONDUCT.md` is a short contributor covenant; `.github/CODEOWNERS` assigns `mm6502` to all files.
- **Test expectation:** none — documentation/config only.

### U5. Pin the package manager

- **Goal:** Declare the exact package-manager version.
- **Requirements:** R6
- **Dependencies:** none
- **Files:** `package.json`
- **Approach:** Add a `packageManager` field pinned to npm@11.19.1, matching the release workflow.
- **Test expectation:** none — metadata only; CI still runs `npm ci` unchanged.

---

## Verification Contract

| Check | Signal | Applies to |
|---|---|---|
| Build, test, eval pass | `npm run build`, `npm test`, `npm run eval:run` (as in CI) | U1–U5 |
| SBOM ships | `npm pack --dry-run` lists `sbom.spdx.json` | U1 |
| Governance files present | `git ls-files` shows `SECURITY.md`, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, `.github/CODEOWNERS`, `.github/dependabot.yml` | U2, U3, U4 |
| Dependabot active | Settings → Code security shows Dependabot enabled; weekly scan scheduled | U3 |

---

## Definition of Done

- CI is green on main after U1–U5.
- The five governance/automation files, `sbom.spdx.json`, and the `packageManager` field are committed.
- Dependabot is enabled and its weekly scan is scheduled.
- No abandoned experimental code remains — this work adds no experimental code.
