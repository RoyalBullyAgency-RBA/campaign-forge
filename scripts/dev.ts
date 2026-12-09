// The app on this machine, against this checkout's own database and a fake ElevenLabs:
//   node scripts/dev.ts
// Sign in as owner@, admin@ or member@campaign-forge.test with the password "password123".
// `bun run dev` is Lovable's and uses the real database: don't try things out there.
import { spawn } from "node:child_process";

import { destroy, start, testEnv } from "./stack.ts";

const env = await testEnv(start());
const fake = `http://127.0.0.1:${env["FAKE_ELEVENLABS_PORT"]}`;
const running = [
  spawn(process.execPath, ["tests/fakes/elevenlabs.ts"], {
    stdio: "inherit",
    env: { ...process.env, ...env },
  }),
  spawn(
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
        VITE_SUPABASE_URL: env["LOCAL_SUPABASE_URL"],
        VITE_SUPABASE_PUBLISHABLE_KEY: env["LOCAL_SUPABASE_KEY"],
        ELEVENLABS_API_KEY: "test-key",
        ELEVENLABS_BASE_URL: fake,
      },
    },
  ),
];

let stopped = false;
const stop = () => {
  if (stopped) return;
  stopped = true;
  for (const child of running) child.kill();
  destroy();
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of running) child.on("exit", stop);
