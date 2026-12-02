// Builds the app with its Supabase URL pointed at the fake host, once per build key, and serves it on the port it is
// given. Every spec of a check, and the next check while the app is unchanged, reuses that build. The key comes from
// e2e/isolation/run.ts, which may start git (e2e/build-key.ts); this runs under the guard, which may not.
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { build, loadEnv, preview } from "vite";
import { builds, FAKE_PUBLISHABLE_KEY, FAKE_URL, servedRecord } from "./fake/host.ts";

const port = Number(process.argv[2]);
const key = process.argv[3] ?? "";
if (!/^[0-9a-f]{16}$/.test(key)) throw new Error(`e2e/serve.ts needs the build key after the port, not "${key}"`);
const outDir = join(builds, key);
const live = loadEnv("production", process.cwd(), "VITE_")["VITE_SUPABASE_URL"];

// What the process has wins over the .env files.
process.env["VITE_SUPABASE_URL"] = FAKE_URL;
process.env["VITE_SUPABASE_PUBLISHABLE_KEY"] = FAKE_PUBLISHABLE_KEY;
process.env["VITE_SUPABASE_PROJECT_ID"] = "fake-backend";
// Always the production build: under Vitest, which sets NODE_ENV=test, Vite would make React's development build,
// and the specs that reuse it would see its warnings. The build key doesn't hold NODE_ENV, since it's set here.
process.env["NODE_ENV"] = "production";

if (existsSync(join(outDir, "index.html"))) {
  console.log(`e2e: the app is unchanged, so this serves its build ${outDir}`);
  const now = new Date();
  utimesSync(outDir, now, now);
} else {
  // Built aside and moved in whole, so another run never serves half a build.
  const aside = `${outDir}.${String(process.pid)}`;
  // The check's guard against repeated work (strict/trace.ts): a second build of one key in a run would show there.
  const traced = process.env["CHECK_TRACE"];
  if (traced !== undefined && traced !== "") appendFileSync(traced, `vite build e2e ${key}\n`);
  // Not minified, so that an error names the app's own functions.
  await build({ logLevel: "error", build: { outDir: aside, emptyOutDir: true, minify: false, reportCompressedSize: false } });
  try {
    renameSync(aside, outDir);
  } catch {
    // Another run built the same key first.
    rmSync(aside, { recursive: true, force: true });
  }
  if (!existsSync(join(outDir, "index.html"))) throw new Error(`the build at ${outDir} is missing`);
}
// A build no run has served for a day goes, and so does one a killed run left aside.
for (const name of readdirSync(builds)) {
  const directory = join(builds, name);
  if (directory !== outDir && Date.now() - statSync(directory).mtimeMs > 24 * 60 * 60 * 1000) {
    rmSync(directory, { recursive: true, force: true });
  }
}

const assets = join(outDir, "assets");
const bundle = readdirSync(assets)
  .filter((file) => file.endsWith(".js"))
  .map((file) => readFileSync(join(assets, file), "utf8"))
  .join("\n");
if (!bundle.includes(FAKE_URL)) throw new Error("the built app does not use the fake Supabase URL");
if (live !== undefined && live !== FAKE_URL && bundle.includes(new URL(live).host)) {
  throw new Error("the built app can reach the live Supabase project");
}

// The fake backend reads the served files from disk, from the build this records for the port.
const record = servedRecord(String(port));
mkdirSync(dirname(record), { recursive: true });
writeFileSync(record, outDir);
await preview({ logLevel: "error", build: { outDir }, preview: { host: "127.0.0.1", port, strictPort: true } });
// e2e/isolation/run.ts waits for this, not for the port: another server on it would answer too.
process.send?.("served");
