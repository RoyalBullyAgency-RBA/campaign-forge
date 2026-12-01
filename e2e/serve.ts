// Builds the app with its Supabase URL pointed at the fake host, and serves it on the port it is given.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { build, loadEnv, preview } from "vite";
import { builtApp, FAKE_PUBLISHABLE_KEY, FAKE_URL } from "./fake/host.ts";

const port = Number(process.argv[2]);
const outDir = builtApp(String(port));
const live = loadEnv("production", process.cwd(), "VITE_")["VITE_SUPABASE_URL"];

// What the process has wins over the .env files.
process.env["VITE_SUPABASE_URL"] = FAKE_URL;
process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = FAKE_PUBLISHABLE_KEY;
process.env["VITE_SUPABASE_PROJECT_ID"] = "fake-backend";

// Not minified, so that an error names the app's own functions.
await build({ logLevel: "error", build: { outDir, emptyOutDir: true, minify: false, reportCompressedSize: false } });

const assets = join(outDir, "assets");
const bundle = readdirSync(assets)
  .filter((file) => file.endsWith(".js"))
  .map((file) => readFileSync(join(assets, file), "utf8"))
  .join("\n");
if (!bundle.includes(FAKE_URL)) throw new Error("the built app does not use the fake Supabase URL");
if (live !== undefined && live !== FAKE_URL && bundle.includes(new URL(live).host)) {
  throw new Error("the built app can reach the live Supabase project");
}

await preview({ logLevel: "error", build: { outDir }, preview: { host: "127.0.0.1", port, strictPort: true } });
// e2e/isolation/run.ts waits for this, not for the port: another server on it would answer too.
process.send?.("served");
