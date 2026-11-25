/** `.invalid` never resolves (RFC 2606), so a request nothing intercepts still reaches no one. */
export const FAKE_HOST = "fake-backend.invalid";
/** Where the app is built for the tests on a port. */
export const builtApp = (port: string) => `node_modules/.cache/e2e/${port}`;
export const FAKE_URL = `http://${FAKE_HOST}`;
export const FAKE_PUBLISHABLE_KEY = "fake-publishable-key";
/** Where supabase-js keeps the session of `FAKE_URL`. */
export const FAKE_SESSION_KEY = "sb-fake-backend-auth-token";
