// A ticket adds an outside service's fake to tests/fakes/index.ts and nothing else: the check, the
// journeys and scripts/dev.ts start whatever is listed there and send the app to it.
import { describe, expect, it } from "vitest";

import { appSettings, portsFor, serveAll, urlOf, type Fake } from "../support/fakes.ts";

/** A fake that answers every call with its own name, and counts the times it was served. */
function fake(name: string, served: string[] = []): Fake {
  return {
    name,
    serve: async (port) => {
      const { createServer } = await import("node:http");
      const server = createServer((_request, response) => response.end(name));
      await new Promise<void>((listening) => server.listen(port, "127.0.0.1", listening));
      served.push(name);
      return {
        close: () => new Promise<void>((closed) => server.close(() => closed())),
      };
    },
    settings: (url) => ({ [`${name}_URL`]: url, [`${name}_API_KEY`]: "a-fake-key" }),
  };
}

describe("an outside service's fake", () => {
  it("gets a port of its own for the run", async () => {
    const ports = await portsFor([fake("VOICES"), fake("VIDEOS")]);
    expect(Object.keys(ports)).toEqual(["FAKE_VOICES_PORT", "FAKE_VIDEOS_PORT"]);
    expect(new Set(Object.values(ports)).size).toBe(2);
  });

  it("is where the app under test is sent, by the settings the fake names", () => {
    const voices = fake("VOICES");
    const env = { FAKE_VOICES_PORT: "4010" };
    expect(urlOf(voices, env)).toBe("http://127.0.0.1:4010");
    expect(appSettings([voices], env)).toEqual({
      VOICES_URL: "http://127.0.0.1:4010",
      VOICES_API_KEY: "a-fake-key",
    });
  });

  it("is served at its port until closed", async () => {
    const served: string[] = [];
    const fakes = [fake("VOICES", served), fake("VIDEOS", served)];
    const env = await portsFor(fakes);
    const close = await serveAll(fakes, env);
    const answers = await Promise.all(
      fakes.map(async (each) => (await fetch(urlOf(each, env))).text()),
    );
    await close();
    expect(answers).toEqual(["VOICES", "VIDEOS"]);
    expect(served).toEqual(["VOICES", "VIDEOS"]);
    await expect(fetch(urlOf(fakes[0] ?? fake("NONE"), env))).rejects.toThrow();
  });

  it("can't be reached before the run gave it a port", () => {
    expect(() => urlOf(fake("VOICES"), {})).toThrow(/FAKE_VOICES_PORT isn't set/);
  });

  it("has a name that can be part of a setting's name", async () => {
    await expect(portsFor([fake("eleven labs")])).rejects.toThrow(/capitals/);
  });
});
