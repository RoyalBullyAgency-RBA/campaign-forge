// dependency-cruiser's recommended-strict preset, as the blocking check runs it. The options only say what to read.
/** @type {import("dependency-cruiser").IConfiguration} */
export default {
  extends: "dependency-cruiser/configs/recommended-strict",
  forbidden: [
    // The one change to the preset. It checks imports against package.json, but the edge functions are Deno code with
    // no package.json: what it finds there are their URL imports, which resolve to types through
    // strict/tsconfig.functions.preset.json. Deno rejects any other package import, and deno check reads the URLs.
    // dependency-cruiser merges this into the preset's rule of the same name, so only its `from` changes. `to` is the
    // preset's, as its types require one.
    {
      name: "no-non-package-json",
      from: { pathNot: "^supabase/functions/" },
      to: { dependencyTypes: ["npm-no-pkg", "npm-unknown"] },
    },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "^node_modules/[.]cache/" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: {
      exportsFields: ["exports"],
      conditionNames: ["import", "require", "node", "default", "types"],
      mainFields: ["module", "main", "types", "typings"],
    },
  },
};
