// The app on this machine, against this checkout's own fresh database: node scripts/dev.ts
// It prints the app's address, and the mailbox's, which catches every email the auth server
// sends. Every outside service is its fake (tests/fakes/index.ts), served from here, so nothing
// spends money or reaches a person. Stop it with Ctrl+C, which deletes the database it started.
// `bun run dev` is Lovable's and reads whatever .env points at: try things out here instead.
import { spawn } from "node:child_process";

import { FAKES } from "../tests/fakes/index.ts";
import { appSettings, serveAll, urlOf } from "../tests/support/fakes.ts";
import { destroy, start, testEnv } from "./stack.ts";

const env = await testEnv(start());
const closeFakes = await serveAll(FAKES, env);
for (const fake of FAKES) console.log(`In place of ${fake.name}: ${urlOf(fake, env)}`);
console.log(
  `Emails the app sends, such as a link to confirm a new email: ${env["LOCAL_MAILBOX_URL"]}`,
);
const app = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "dev",
    "--port",
    env["APP_PORT"] ?? "",
    "--strictPort",
    "--host",
    "127.0.0.1",
  ],
  {
    stdio: "inherit",
    env: {
      ...process.env,
      SUPABASE_URL: env["LOCAL_SUPABASE_URL"],
      SUPABASE_PUBLISHABLE_KEY: env["LOCAL_SUPABASE_PUBLISHABLE_KEY"],
      ...appSettings(FAKES, env),
    },
  },
);

let stopped = false;
const stop = () => {
  if (stopped) return;
  stopped = true;
  app.kill();
  void closeFakes();
  destroy();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
app.on("exit", stop);
