/** @type {import("knip").KnipConfig} */
export default {
  entry: ["supabase/functions/*/index.ts", "supabase/functions/**/*.test.ts", "strict/*.{js,ts}", "strict/types/*.d.ts"],
  project: ["**/*.{ts,tsx,js,mjs,cjs,css}"],
  includeEntryExports: true,
  // The tools these configure load them by path, and the declarations stand in for URL imports.
  ignoreIssues: { "strict/{*.config,dependency-cruiser,knip-hints}.{js,ts}": ["exports"], "strict/types/*.d.ts": ["exports", "types"] },
  // strict/tsconfig.functions.json maps the functions' URL imports to these.
  ignoreDependencies: [
    "functions-fflate",
    "functions-jsquash-webp",
    "functions-mammoth",
    "functions-supabase-js-2.49.4",
    "functions-supabase-js-2.57.4",
    "functions-unpdf",
  ],
};
