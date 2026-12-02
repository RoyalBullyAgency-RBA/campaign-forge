import { readFileSync } from "node:fs";

/** `.invalid` never resolves (RFC 2606), so a request nothing intercepts still reaches no one. */
export const FAKE_HOST = "fake-backend.invalid";
/** Where e2e/serve.ts keeps the app's builds, one per build key. */
export const builds = "node_modules/.cache/e2e/builds";
/** Where e2e/serve.ts records which build it serves on a port. */
export const servedRecord = (port: string) => `node_modules/.cache/e2e/served-${port}`;
/** The build served on a port. */
export const builtApp = (port: string) => readFileSync(servedRecord(port), "utf8");
export const FAKE_URL = `http://${FAKE_HOST}`;
export const FAKE_PUBLISHABLE_KEY = "fake-publishable-key";
/** Where supabase-js keeps the session of `FAKE_URL`. */
export const FAKE_SESSION_KEY = "sb-fake-backend-auth-token";
