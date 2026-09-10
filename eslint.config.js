import js from "@eslint/js";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "dist",
      "build",
      "coverage",
      "playwright-report",
      "test-results",
      // Generated Supabase artifacts — owned by tooling, not by us
      "src/integrations/supabase/types.ts",
      "src/integrations/supabase/client.ts",
      "supabase/functions/**", // Deno runtime, separate tsconfig
    ],
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // shadcn/ui components ship with empty interfaces that extend Radix props
      "@typescript-eslint/no-empty-object-type": "off",
      // App code regularly receives untyped JSON from Supabase/AI responses.
      // Prefer real types where possible; downgraded to warn so the build is not
      // gated by every integration boundary.
      "@typescript-eslint/no-explicit-any": "warn",
      "@typescript-eslint/no-unused-vars": [
        "warn",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      // Hooks rules-of-hooks stays as error (inherited from recommended)
    },
  },
  {
    // Tests: relax a few rules
    files: ["**/*.test.{ts,tsx}", "src/test/**"],
    rules: {
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);
