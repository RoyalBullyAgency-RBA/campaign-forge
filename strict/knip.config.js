import { fileURLToPath } from "node:url";
import tsconfig from "./tsconfig.functions.json" with { type: "json" };

/** The URL imports that declarations in strict/types stand in for, each with the path of its declarations. */
const declared = Object.entries(tsconfig.compilerOptions.paths).flatMap(([url, [path = ""]]) =>
  path.startsWith("./types/")
    ? [{ url, path: fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/") }]
    : [],
);

/** @type {import("knip").KnipConfig} */
export default {
  entry: ["supabase/functions/*/index.ts", "supabase/functions/**/*.test.ts", "strict/*.{js,ts}"],
  project: ["**/*.{ts,tsx,js,mjs,cjs,css}"],
  includeEntryExports: true,
  // Knip cannot resolve a URL, so it reads the functions as if they imported the declarations.
  compilers: {
    ts: (text) =>
      declared.reduce(
        (result, { url, path }) => result.replaceAll(`"${url}"`, `"${path}"`).replaceAll(`'${url}'`, `'${path}'`),
        text,
      ),
  },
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
