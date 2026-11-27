// What the guard, the run and the config share. Importing it installs nothing.

/** The ports on this machine that a guarded process may reach, separated by commas. */
export const ALLOWED_PORTS = "E2E_ALLOWED_PORTS";
/** Where the workers reach the browser. */
export const BROWSER_ENDPOINT = "E2E_BROWSER_WS";
/** The live Supabase URL the app is built with outside the tests, so that a test can check it is not used. */
export const LIVE_URL = "E2E_LIVE_SUPABASE_URL";
export const INSTALLED = Symbol.for("campaign-forge.e2e.isolated");

/** Whether this process runs under the guard and Node's permission model. */
export const isolated = () => Reflect.get(globalThis, INSTALLED) === true && underPermission();

/** Whether Node's permission model is on. The types say it always is. */
export function underPermission(): boolean {
  const permission: unknown = Reflect.get(process, "permission");
  return permission !== undefined;
}
