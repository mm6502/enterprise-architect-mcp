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

## Socket score: no shrinkwrap, no SDK pin, keep the `object-inspect` hold

The package must not ship `npm-shrinkwrap.json`: Socket raises a High-severity
alert for any package that does, and it lowered the score. Pinning
`@modelcontextprotocol/sdk` to an older release did not raise it either and added
CVE alerts. The `object-inspect` entry in `dependencies` is not used by the code:
it holds a transitive dependency of the SDK at 1.13.4, because Socket flags 1.14's
generated Unicode table as obfuscated code. Leave it, and its Dependabot ignore
rule, until the gate for removing it opens. The measurements, the causal chain and
both gates are in
[docs/solutions/tooling-decisions/mcp-sdk-socket-score-investigation.md](docs/solutions/tooling-decisions/mcp-sdk-socket-score-investigation.md).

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
