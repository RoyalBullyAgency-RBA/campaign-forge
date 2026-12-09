import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

import {
  CLOCK_IN_TESTS,
  EARLY_READS,
  PARTIAL_READS,
  RAW_CONTROLS,
  RERUNS,
  SHARED_STATE,
  SLEEPS,
  STALE_REFRESHES,
  SWALLOWED_ERRORS,
  TIMEOUTS,
  TIMERS_IN_FAKES,
  UNCHECKED_INPUT,
  UNVERSIONED_UPDATES,
} from "./eslint-rules/banned.js";
import comments from "./eslint-rules/comments.js";
import doors from "./eslint-rules/doors.js";

// A later block's `no-restricted-syntax` replaces an earlier block's, so each group of files gets
// its whole list here. The lists and what each catches are in eslint-rules/banned.js.
const banned = (...lists) => ["error", ...lists.flat()];

export default tseslint.config(
  {
    ignores: [
      "dist",
      ".output",
      ".vinxi",
      ".oj-cache",
      ".proof",
      ".scratch",
      ".stack",
      "src/routeTree.gen.ts",
      "src/data/database.types.ts",
    ],
  },
  {
    // A comment can't switch a rule off: the only way past a check is to change this file.
    linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: "error" },
    plugins: { comments },
    rules: { "comments/no-switching-off": "error" },
  },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommendedTypeChecked],
    files: ["**/*.{ts,tsx}"],
    // shadcn's wrappers are the elements they wrap, so the rules for a button hold for a Button.
    settings: {
      "jsx-a11y": {
        components: { Button: "button", Input: "input", Label: "label", Textarea: "textarea" },
      },
    },
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    plugins: {
      "jsx-a11y": jsxA11y,
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      // Pages a keyboard and a screen reader can use. The browser journeys check the rest with axe.
      ...jsxA11y.flatConfigs.recommended.rules,
      // False alarm: the rule is about a page that moves focus as it loads. Every autoFocus here is
      // on the first field of something the person just opened, which is where focus belongs.
      "jsx-a11y/no-autofocus": "off",
      // shadcn's Checkbox and Switch are controls, which the rule can't tell from their names.
      "jsx-a11y/label-has-associated-control": [
        "error",
        { controlComponents: ["Checkbox", "Switch"], depth: 3 },
      ],
      // A group that shows its note when focused takes the Tab key, so a keyboard reaches the note.
      "jsx-a11y/no-noninteractive-tabindex": ["error", { tags: [], roles: ["tabpanel", "group"] }],
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": [
        "error",
        {
          allowConstantExport: true,
          // shadcn/ui files export these helpers next to their components.
          allowExportNames: [
            "badgeVariants",
            "buttonVariants",
            "navigationMenuTriggerStyle",
            "toggleVariants",
            "useFormField",
            "useSidebar",
            "Route",
          ],
        },
      ],
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" },
      ],
      "@typescript-eslint/ban-ts-comment": [
        "error",
        {
          "ts-ignore": true,
          "ts-expect-error": true,
          "ts-nocheck": true,
          "ts-check": false,
        },
      ],
      "@typescript-eslint/switch-exhaustiveness-check": [
        "error",
        { considerDefaultExhaustiveForUnions: false, requireDefaultForNonUnion: true },
      ],
      "@typescript-eslint/no-floating-promises": "error",
      // What a promise rejects with is unknown: `.catch((e: Error) => …)` only claims otherwise.
      "@typescript-eslint/use-unknown-in-catch-callback-variable": "error",
      "@typescript-eslint/consistent-type-assertions": ["error", { assertionStyle: "never" }],
      "@typescript-eslint/no-non-null-assertion": "error",
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    plugins: { doors },
    rules: {
      "doors/only-through-door": "error",
      "no-restricted-syntax": banned(
        SWALLOWED_ERRORS,
        UNCHECKED_INPUT,
        UNVERSIONED_UPDATES,
        PARTIAL_READS,
        RAW_CONTROLS,
        STALE_REFRESHES,
      ),
    },
  },
  {
    // The one file that unwraps a database answer and pages a list, so it may do both itself.
    files: ["src/data/supabase.ts"],
    rules: {
      "no-restricted-syntax": banned(
        SWALLOWED_ERRORS,
        UNCHECKED_INPUT,
        UNVERSIONED_UPDATES,
        RAW_CONTROLS,
        STALE_REFRESHES,
      ),
    },
  },
  {
    // The one file that holds the real button and form, which every other control goes through.
    files: ["src/components/ui/action.tsx"],
    rules: {
      "no-restricted-syntax": banned(
        SWALLOWED_ERRORS,
        UNCHECKED_INPUT,
        UNVERSIONED_UPDATES,
        PARTIAL_READS,
        STALE_REFRESHES,
      ),
    },
  },
  {
    // The one file that reads lists again after a change, for every other file to do it through.
    files: ["src/data/queries.ts"],
    rules: {
      "no-restricted-syntax": banned(
        SWALLOWED_ERRORS,
        UNCHECKED_INPUT,
        UNVERSIONED_UPDATES,
        PARTIAL_READS,
        RAW_CONTROLS,
      ),
    },
  },
  {
    // Tests own their world: none waits a fixed time, raises a limit, runs again until it passes,
    // leans on another test's leftovers, or reads the clock.
    files: ["tests/**/*.{ts,tsx}", "src/test/**", "src/**/*.{test,spec}.{ts,tsx}"],
    ignores: ["tests/fakes/**"],
    rules: {
      "no-restricted-syntax": banned(SLEEPS, TIMEOUTS, RERUNS, SHARED_STATE, CLOCK_IN_TESTS),
    },
  },
  {
    // A journey waits for what it expects. It never reads the page once and goes by what it saw.
    files: ["tests/e2e/**/*.ts"],
    rules: {
      "no-restricted-syntax": banned(
        SLEEPS,
        TIMEOUTS,
        RERUNS,
        SHARED_STATE,
        CLOCK_IN_TESTS,
        EARLY_READS,
      ),
    },
  },
  {
    // A fake is a server of its own, so it keeps state between calls. It changes only when called.
    files: ["tests/fakes/**"],
    rules: { "no-restricted-syntax": banned(TIMERS_IN_FAKES, CLOCK_IN_TESTS) },
  },
  {
    // The runners keep their own limits and run each test once.
    files: ["playwright.config.ts", "vitest.config.ts"],
    rules: { "no-restricted-syntax": banned(TIMEOUTS, RERUNS) },
  },
  {
    // TanStack Router splits route files itself, so a route file may export Route beside its components.
    files: ["src/routes/**/*.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    // Code this repo doesn't own: shadcn/ui's generated components and Lovable's server plumbing.
    // They keep the type-aware rules but may cast, as they ship.
    files: [
      "src/components/ui/**",
      "src/lib/error-capture.ts",
      "src/lib/lovable-error-reporting.ts",
      "src/server.ts",
    ],
    rules: { "@typescript-eslint/consistent-type-assertions": "off" },
  },
  {
    // False alarm: shadcn's wrappers are given their content by whoever uses them, as props the
    // rule can't see into. The pages they end up on are checked by axe in the browser journeys.
    files: ["src/components/ui/**"],
    rules: { "jsx-a11y/heading-has-content": "off", "jsx-a11y/anchor-has-content": "off" },
  },
  eslintPluginPrettier,
);
