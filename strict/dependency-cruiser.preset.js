// dependency-cruiser's recommended-strict preset, as the blocking check runs it. The options only say what to read.
/** @type {import("dependency-cruiser").IConfiguration & Required<Pick<import("dependency-cruiser").IConfiguration, "options">>} */
export default {
  extends: "dependency-cruiser/configs/recommended-strict",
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
