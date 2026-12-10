// How an outside service's fake is started beside the app and reached. A ticket that first talks
// to a service adds its fake to the list in tests/fakes/index.ts, and nothing else: the check,
// scripts/test.ts and scripts/dev.ts give each fake on the list a port, serve it, and start the
// app with the settings that send it there. Node runs this file as it is, for the scripts.
import { createServer } from "node:net";

/** A fake of one outside service: a server on this machine the app calls in place of the real one. */
export type Fake = {
  /** The service, in capitals as in a setting's name: ELEVENLABS. */
  name: string;
  /** Serves the fake on this machine at the port, until closed. */
  serve: (port: number) => Promise<{ close: () => Promise<void> }>;
  /** The app's settings that send it to the fake at this address, such as its URL and a key. */
  settings: (url: string) => Record<string, string>;
};

type Env = Record<string, string | undefined>;

/** The setting that holds a fake's port for this run. */
const portName = (fake: Fake) => `FAKE_${fake.name}_PORT`;

/** A port nothing is listening on, held until `release` so the next one asked for is another. */
function heldPort(): Promise<{ port: number; release: () => Promise<void> }> {
  return new Promise((resolve, reject) => {
    const server = createServer();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      if (typeof address !== "object" || !address) {
        reject(new Error("The system gave no free port."));
        return;
      }
      resolve({
        port: address.port,
        release: () => new Promise<void>((released) => server.close(() => released())),
      });
    });
  });
}

/** A free port for each fake, as the settings this run's tests and scripts read it from. */
export async function portsFor(fakes: Fake[]): Promise<Record<string, string>> {
  for (const fake of fakes) {
    if (!/^[A-Z][A-Z0-9_]*$/.test(fake.name)) {
      throw new Error(
        `A fake's name is part of a setting's name, so it is capitals, digits and _: "${fake.name}" isn't.`,
      );
    }
  }
  const held = await Promise.all(fakes.map(() => heldPort()));
  await Promise.all(held.map((each) => each.release()));
  return Object.fromEntries(
    fakes.map((fake, index) => [portName(fake), String(held[index]?.port)]),
  );
}

/** Where this run's fake is: the app is sent there, and a test that asks it something asks there. */
export function urlOf(fake: Fake, env: Env = process.env): string {
  const port = env[portName(fake)];
  if (!port) {
    throw new Error(
      `${portName(fake)} isn't set. The check gives each fake its port: node scripts/check.ts, or node scripts/test.ts <file> <junit report> for one file.`,
    );
  }
  return `http://127.0.0.1:${port}`;
}

/** The settings the app is started with, so that every outside call it makes goes to a fake. */
export function appSettings(fakes: Fake[], env: Env = process.env): Record<string, string> {
  const settings: Record<string, string> = {};
  for (const fake of fakes) Object.assign(settings, fake.settings(urlOf(fake, env)));
  return settings;
}

/** Serves every fake at its port. The answer closes them all. */
export async function serveAll(
  fakes: Fake[],
  env: Env = process.env,
): Promise<() => Promise<void>> {
  const serving: { close: () => Promise<void> }[] = [];
  for (const fake of fakes) serving.push(await fake.serve(Number(new URL(urlOf(fake, env)).port)));
  return async () => {
    await Promise.all(serving.map((each) => each.close()));
  };
}
