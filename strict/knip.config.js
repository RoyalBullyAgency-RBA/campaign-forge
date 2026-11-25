import { fileURLToPath } from "node:url";
import { loadedByTools } from "./loaded-by-tools.js";
import tsconfig from "./tsconfig.functions.json" with { type: "json" };

/** The URL imports that declarations in strict/types stand in for, each with the path of its declarations. */
const declared = Object.entries(tsconfig.compilerOptions.paths).flatMap(([url, [path = ""]]) =>
  path.startsWith("./types/")
    ? [{ url, path: fileURLToPath(new URL(path, import.meta.url)).replaceAll("\\", "/") }]
    : [],
);

/**
 * Knip cannot resolve a URL, so it reads the functions as if they imported the declarations.
 * It also lets an export through when one of these tags is above it, so the tags are blanked.
 * @param {string} text
 */
const compile = (text) =>
  declared
    .reduce(
      (result, { url, path }) => result.replaceAll(`"${url}"`, `"${path}"`).replaceAll(`'${url}'`, `'${path}'`),
      text,
    )
    .replaceAll(/@(?=(?:public|beta|alias)\b)/g, " ");

/**
 * The files a style sheet loads, as imports.
 * @param {string} text
 */
const loadedFiles = (text) =>
  [...text.matchAll(/(?:url\(|@import)\s*["']?([.][^"')\s]+)/g)].map(([, path]) => `import "${path ?? ""}";`).join("\n");

const code = ["ts", "tsx", "mts", "cts", "js", "jsx", "mjs", "cjs"];
const styles = ["css", "scss", "sass", "less"];
const otherSource = ["mdx", "vue", "svelte"];
/** Used only when something imports them in src. Elsewhere they are read by path or URL, which knip cannot see. */
const assets = ["json", "html", "svg", "png", "jpg", "jpeg", "gif", "webp", "avif", "woff", "woff2"];
const source = [...code, ...styles, ...otherSource];

/**
 * @param {string[]} extensions
 * @param {(text: string) => string} compiler
 */
const compilersFor = (extensions, compiler) =>
  Object.fromEntries(extensions.map((extension) => [extension, compiler]));

/** @type {import("knip").KnipConfig} */
export default {
  // Knip checks the exports only of entries listed here, not of those its plugins find.
  entry: [
    "src/main.tsx",
    "src/vite-env.d.ts",
    "src/test/setup.ts",
    "src/**/*.{test,spec}.{ts,tsx}",
    "e2e/**/*.spec.ts",
    "supabase/functions/!(_*)/index.ts",
    "supabase/functions/**/*.test.ts",
    "strict/run.ts",
    "strict/**/*.test.ts",
    ...loadedByTools,
  ],
  project: [`**/*.{${source.join(",")}}`, `src/**/*.{${[...source, ...assets].join(",")}}`],
  includeEntryExports: true,
  // Otherwise the plugins' broad patterns make any test, mock, benchmark or config a used file.
  vitest: { config: ["vitest.config.ts", "strict/vitest.config.ts"], entry: ["!**"] },
  playwright: { config: ["playwright.config.ts"], entry: ["!**"] },
  eslint: { config: ["eslint.config.js", "strict/eslint.config.js"] },
  vite: { config: ["vite.config.ts"] },
  node: false,
  // Knip reports an unused file only if its extension is code or has a compiler.
  compilers: {
    ...compilersFor(code, compile),
    ...compilersFor(styles, loadedFiles),
    ...compilersFor([...otherSource, ...assets], () => ""),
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
