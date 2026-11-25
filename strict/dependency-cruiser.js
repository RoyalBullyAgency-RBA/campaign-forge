// Layers, lowest first. A layer imports only itself and the layers below it.
// src/test holds tests and src/main.tsx, src/App.tsx sit above every layer.
const layers = [
  "src/integrations/",
  "src/lib/",
  "src/contexts/",
  "src/hooks/",
  "src/components/ui/",
  "src/components/shared/",
  "src/components/(?!ui/|shared/)",
  "src/content/",
  "src/pages/",
  "src/(main|App)[.]tsx$",
];

const tests = "[.](test|spec)[.]tsx?$|^src/test/";

/** @type {import("dependency-cruiser").IForbiddenRuleType[]} */
const layerRules = layers.slice(0, -1).map((layer, index) => ({
  name: `layer-${layer.replace(/^src[/]/, "").replace(/[/]([(].*)?$/, "").replace("/", "-")}`,
  comment: `${layer} may not import a layer above it.`,
  severity: "error",
  from: { path: `^${layer}`, pathNot: tests },
  to: { path: layers.slice(index + 1).map((above) => `^${above}`) },
}));

/** @type {import("dependency-cruiser").IConfiguration} */
export default {
  forbidden: [
    { name: "no-circular", severity: "error", from: {}, to: { circular: true } },
    { name: "no-unresolved", severity: "error", from: {}, to: { couldNotResolve: true } },
    {
      name: "no-orphans",
      severity: "error",
      from: {
        orphan: true,
        // Loaded by a tool or as an ambient declaration, so nothing imports them.
        pathNot: ["^[^/]+[.](config[.])?(ts|js|mjs|cjs)$", "^strict/[^/]+$", "[.]d[.]ts$", "[.](test|spec)[.]tsx?$"],
      },
      to: {},
    },
    { name: "src-not-functions", severity: "error", from: { path: "^src/" }, to: { path: "^supabase/" } },
    {
      name: "functions-not-app",
      severity: "error",
      from: { path: "^supabase/functions/" },
      to: { path: "^(src|e2e|strict)/", pathNot: "^strict/types/" },
    },
    { name: "src-not-tooling", severity: "error", from: { path: "^src/" }, to: { path: "^(e2e|strict)/|^[^/]+[.](ts|js|mjs|cjs|json)$" } },
    {
      name: "e2e-not-src",
      comment: "Except the generated types, which the fake backend takes its tables from.",
      severity: "error",
      from: { path: "^e2e/" },
      to: { path: "^(src|supabase)/", pathNot: "^src/integrations/supabase/types[.]ts$" },
    },
    {
      name: "function-not-function",
      comment: "What two functions need belongs in _shared.",
      severity: "error",
      from: { path: "^supabase/functions/([^/]+)/" },
      to: { path: "^supabase/functions/", pathNot: "^supabase/functions/($1|_shared)/" },
    },
    {
      name: "not-to-test",
      severity: "error",
      from: { pathNot: tests },
      to: { path: "^(src|supabase)/.*[.](test|spec)[.]tsx?$|^src/test/" },
    },
    {
      name: "src-not-dev-dependency",
      severity: "error",
      from: { path: "^src/", pathNot: [tests, "[.]d[.]ts$"] },
      to: { dependencyTypes: ["npm-dev", "npm-no-pkg", "npm-unknown"], dependencyTypesNot: ["npm"] },
    },
    { name: "no-deprecated-package", severity: "error", from: {}, to: { dependencyTypes: ["deprecated"] } },
    { name: "no-node-builtins-in-src", severity: "error", from: { path: "^src/" }, to: { dependencyTypes: ["core"] } },
    ...layerRules,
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
