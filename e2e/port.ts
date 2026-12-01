import { execFileSync } from "node:child_process";

const askFreePort =
  "const s = require('node:net').createServer(); s.listen(0, '127.0.0.1', () => { process.stdout.write(String(s.address().port)); s.close(); });";

/**
 * The app's port: `E2E_PORT` if set, otherwise a free port of this machine. The first config load
 * picks it and puts it in the environment, so Playwright's workers load the same one, and two
 * checkouts can run their tests at once.
 */
export function appPort(): number {
  process.env["E2E_PORT"] ??= execFileSync(process.execPath, ["-e", askFreePort], { encoding: "utf8" });
  const port = Number(process.env["E2E_PORT"]);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error(`E2E_PORT must be a port number from 1 to 65535, not "${process.env["E2E_PORT"]}"`);
  }
  return port;
}
