import { defineConfig } from "eslint/config";
import tseslint from "typescript-eslint";

/**
 * Type-aware lint, deliberately narrow: the only rule is `no-deprecated`, which
 * reports use of `@deprecated` APIs. `tsc` cannot report these — deprecation is
 * a suggestion diagnostic served by the language service, so a build passes and
 * only the editor shows the strikethrough. This gate is what puts that signal in
 * CI. Add rules one at a time; a broad preset would fail on pre-existing code.
 *
 * Scope is `src`, plus this file — it sits outside the build tsconfig, so it is
 * reached through `allowDefaultProject`. Test and eval files are out of scope:
 * they rely on ts-jest to resolve extensionless imports, which leaves those
 * imports unresolved to the parser, so a type-aware rule could not reliably see
 * a deprecation there.
 */
export default defineConfig({
  files: ["src/**/*.{ts,mts,cts}", "eslint.config.js"],
  languageOptions: {
    parser: tseslint.parser,
    parserOptions: {
      projectService: {
        allowDefaultProject: ["eslint.config.js"],
      },
      tsconfigRootDir: import.meta.dirname,
    },
  },
  plugins: { "@typescript-eslint": tseslint.plugin },
  rules: {
    "@typescript-eslint/no-deprecated": "error",
  },
});
