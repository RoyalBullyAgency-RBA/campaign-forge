// @lovable.dev/vite-tanstack-config already includes the following — do NOT add them manually
// or the app will break with duplicate plugins:
//   - TanStack devtools (dev-only, first), tanstackStart, viteReact, tailwindcss, tsConfigPaths,
//     nitro (build-only using cloudflare as a default target), VITE_* env injection, @ path alias,
//     React/TanStack dedupe, error logger plugins, and sandbox detection (port/host/strictPort).
// Never set ssr.external or resolve.external: the Worker has no runtime module resolution, so
// the build fails. Never add compression (compressPublicAssets, vite-plugin-compression):
// hosting already compresses at the edge.
// You can pass additional config via defineConfig({ vite: { ... }, etc... }) if needed.
import { readdirSync, realpathSync } from "node:fs";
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
      const root = normalizePath(realpathSync(config.root));
      const entries = join(root, "node_modules", ".bun");
      for (const entry of readdirSync(entries)) {
        const store = normalizePath(dirname(realpathSync(join(entries, entry))));
        if (store.startsWith(`${root}/`)) continue;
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
