# Contributing

Thanks for taking a look. This is a small, single-maintainer project, so the
most useful contributions are clear bug reports and focused pull requests.

## Development setup

Requires Node.js 22 or newer — the server uses the built-in `node:sqlite`
module. The server runs on newer Node versions too, but `@types/node` stays on
the 22 major so the compiler rejects APIs missing from the minimum supported
runtime. Dependabot is configured to skip major `@types/node` bumps; raise it by
hand when the `engines` floor moves.

TypeScript is installed twice on purpose: `npx tsc` is the native TypeScript 7
compiler (`@typescript/native`), while the `typescript` package is aliased to
`@typescript/typescript6`, because ts-jest and typescript-eslint need the
JavaScript compiler API that TypeScript 7 does not ship. Use `npx tsc6` to
compare against the TypeScript 6 compiler. Drop the alias once those tools
support TypeScript 7 directly. The `overrides` entry satisfies
typescript-eslint's optional `@typescript/native` peer, which otherwise makes
`npm sbom` under npm 10 report an invalid tree.

```bash
npm ci
npm run build
npm test
```

`npm run eval:run` runs the evaluation fixture used by CI; `npm run watch`
recompiles in the background during development.

## The published package ships a production shrinkwrap

`package-lock.json` is the committed lockfile. At release time
`npm run shrinkwrap:generate` prunes it to the production tree and writes
`npm-shrinkwrap.json`, which goes into the tarball (it is git-ignored). `npx`
then installs the exact dependency tree that CI tested instead of re-resolving
the semver ranges on the day. Development dependencies are left out on purpose,
and the release also strips `devDependencies` and `overrides` from the
`package.json` inside the tarball (`scripts/strip-dev-manifest.mjs`; the
repository keeps the full manifest): Socket resolves a package's
devDependencies from their ranges on the day it scans, so tooling such as `jest`
and `tsx` would otherwise count against the package although no user installs
it. Do not keep a generated
`npm-shrinkwrap.json` in your working copy — npm would prefer it over
`package-lock.json`. The pinned tree only moves when the lockfile does, so
Dependabot updates are what keep it patched.

## The compiled output is committed

`dist/` is checked in on purpose: `npx` runs the published package straight
from it. After changing anything under `src/`, rebuild and commit the
regenerated output with your change:

```bash
npm run build
git add dist
```

CI fails when `dist/` no longer matches `src/`, so a source change without its
rebuilt output will not pass.

## Tests

Tests live in `test/` and run with Jest:

```bash
npm test
```

Add or update a test alongside any behavior change. Prefer driving the behavior
through its real entry point over asserting on internals.

## Pull requests

- Keep a pull request to one concern, and describe the behavior it changes.
- Run `npm run build` and `npm test` before opening it.
- Do not edit `src/version.ts` by hand — it is stamped by the release workflow.

## Reporting security issues

Please do not open a public issue for a vulnerability. See
[SECURITY.md](SECURITY.md) for the private reporting route.
