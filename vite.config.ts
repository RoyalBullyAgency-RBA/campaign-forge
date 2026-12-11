// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { existsSync, lstatSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join } from "node:path";

import { defineConfig } from "@lovable.dev/vite-tanstack-config";
import { normalizePath, type Plugin } from "vite";

/**
 * bun installs packages into one store shared by the whole PC (bunfig.toml), and node_modules
 * links into it, so the dev server finds a package's files, such as the app's font, outside the
 * project. It serves only folders it's allowed, so this adds the store, and nothing else outside
 * the project, beside what it already allows.
 */
function sharedStore(): Plugin {
  return {
    name: "bun-shared-store",
    apply: "serve",
    configResolved(config) {
      // Installed another way (npm, or bun's hoisted linker), node_modules has no store to allow.
      const entries = join(config.root, "node_modules", ".bun");
      if (!existsSync(entries)) return;
      // A package built for this checkout alone is a folder here; one from the store is a link
      // into it. That holds even where node_modules is itself a link to somewhere else.
      for (const entry of readdirSync(entries)) {
        const path = join(entries, entry);
        if (!lstatSync(path).isSymbolicLink()) continue;
        const store = normalizePath(dirname(realpathSync(path)));
        if (!config.server.fs.allow.includes(store)) config.server.fs.allow.push(store);
        return;
      }
    },
  };
}

export default defineConfig({
  tanstackStart: {
    // Redirect TanStack Start's bundled server entry to src/server.ts (our SSR error wrapper).
    // nitro/vite builds from this
    server: { entry: "server" },
  },
  vite: { plugins: [sharedStore()] },
});
