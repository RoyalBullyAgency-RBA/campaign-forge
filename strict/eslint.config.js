import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { reactRefresh } from "eslint-plugin-react-refresh";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import { generated } from "./generated.js";
import { noFixedWaits } from "./no-fixed-waits.ts";
import { plugin as strict } from "./no-indirect-deprecated.ts";

export default defineConfig(
  {
    ignores: [
      "dist/**",
      "dist-ssr/**",
      "coverage/**",
      "playwright-report/**",
      "test-results/**",
      ".scratch/**",
      ...generated,
    ],
  },
  {
    linterOptions: {
      noInlineConfig: true,
      reportUnusedDisableDirectives: "error",
      reportUnusedInlineConfigs: "error",
    },
  },
  js.configs.recommended,
  tseslint.configs.strictTypeChecked,
  tseslint.configs.stylisticTypeChecked,
  {
    files: ["**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"],
    languageOptions: {
      globals: globals.node,
      parserOptions: { tsconfigRootDir: import.meta.dirname, project: "./tsconfig.node.json" },
    },
    plugins: { strict },
    rules: {
      "strict/no-indirect-deprecated": "error",
      "no-restricted-syntax": ["error", ...noFixedWaits],
      "@typescript-eslint/no-confusing-void-expression": "off",
      "@typescript-eslint/array-type": "off",
      "@typescript-eslint/prefer-optional-chain": "off",
      "@typescript-eslint/consistent-type-definitions": "off",
      "@typescript-eslint/prefer-regexp-exec": "off",
      "@typescript-eslint/non-nullable-type-assertion-style": "off",
      "@typescript-eslint/no-empty-function": "off",
      "@typescript-eslint/prefer-string-starts-ends-with": "off",
      "@typescript-eslint/prefer-includes": "off",
      "@typescript-eslint/no-unnecessary-template-expression": "off",
      "@typescript-eslint/no-unnecessary-type-conversion": "off",
      // strictTypeChecked's options, with numbers allowed.
      "@typescript-eslint/restrict-template-expressions": [
        "error",
        {
          allowAny: false,
          allowBoolean: false,
          allowNever: false,
          allowNullish: false,
          allowNumber: true,
          allowRegExp: false,
        },
      ],
      "@typescript-eslint/ban-ts-comment": [
        "error",
        { "ts-check": false, "ts-expect-error": true, "ts-ignore": true, "ts-nocheck": true },
      ],
      // A comment that silences deno lint, which cannot refuse it itself.
      "no-warning-comments": [
        "error",
        { terms: ["deno-lint-ignore"], location: "anywhere" },
      ],
    },
  },
  {
    files: ["src/**"],
    languageOptions: { globals: globals.browser, parserOptions: { project: "./tsconfig.app.json" } },
    // Only its rules: the type of its configs, which this file never uses, does not fit ESLint 10's Plugin.
    plugins: { "react-hooks": { meta: reactHooks.meta, rules: reactHooks.rules }, "react-refresh": reactRefresh.plugin },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      "react-refresh/only-export-components": "error",
    },
  },
  {
    files: ["supabase/functions/**", "strict/types/**"],
    languageOptions: { parserOptions: { project: "./tsconfig.functions.json" } },
  },
);
