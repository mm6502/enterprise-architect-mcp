import tseslint from "typescript-eslint";

/**
 * Type-aware lint, deliberately narrow: the only rule is `no-deprecated`, which
 * reports use of `@deprecated` APIs. `tsc` cannot report these — deprecation is
 * a suggestion diagnostic served by the language service, so a build passes and
 * only the editor shows the strikethrough. This gate is what puts that signal in
 * CI. Add rules one at a time; a broad preset would fail on pre-existing code.
 *
 * Scope is `src` only: test and eval files import without `.js` extensions
 * (ts-jest resolves them), which leaves those imports unresolved to the parser,
 * so a type-aware rule could not reliably see a deprecation there.
 */
export default tseslint.config({
  files: ["src/**/*.ts"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      project: ["./tsconfig.json"],
      tsconfigRootDir: import.meta.dirname,
    },
  },
  plugins: { "@typescript-eslint": tseslint.plugin },
  rules: {
    "@typescript-eslint/no-deprecated": "error",
  },
});
