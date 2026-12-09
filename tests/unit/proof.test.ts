// The proof rules fail a journey that shows nothing and a screen nothing shows, and name the fix.
import { describe, expect, it } from "vitest";

import { onScreen, problems, screenOf, type Proof, type Screen } from "../proof/proof";

const page = 'export const Route = createFileRoute("/x")({ component: Page });';
const redirect =
  'export const Route = createFileRoute("/x")({ beforeLoad: () => { redirect({ to: "/y", throw: true }); } });';

describe("which route files are screens", () => {
  it("a file that names a component is a screen, at its own path", () => {
    expect(screenOf("sign-in.tsx", page)).toEqual({
      path: "/sign-in",
      file: "src/routes/sign-in.tsx",
    });
    expect(screenOf("_app/clients.$clientId.profile.tsx", page)?.path).toBe(
      "/clients/$clientId/profile",
    );
    expect(screenOf("_app/clients.index.tsx", page)?.path).toBe("/clients");
    expect(screenOf("join.$token.tsx", page)?.path).toBe("/join/$token");
  });

  it("a file that only redirects, and a layout, are not", () => {
    expect(screenOf("index.tsx", redirect)).toBeNull();
    expect(screenOf("_app/settings.index.tsx", redirect)).toBeNull();
    expect(screenOf("_app.tsx", page)).toBeNull();
    expect(screenOf("__root.tsx", page)).toBeNull();
  });
});

describe("whether a page is a screen", () => {
  it("matches part by part, with $name standing for any one part", () => {
    expect(onScreen("/clients/$clientId/profile", "/clients/7f3a/profile")).toBe(true);
    expect(onScreen("/clients/$clientId/profile", "/clients/7f3a/settings")).toBe(false);
    expect(onScreen("/clients", "/clients/")).toBe(true);
    expect(onScreen("/clients", "/clients/7f3a")).toBe(false);
    expect(onScreen("/join/$token", "/join")).toBe(false);
  });
});

const screens: Screen[] = [
  { path: "/clients", file: "src/routes/_app/clients.index.tsx" },
  { path: "/clients/$clientId/profile", file: "src/routes/_app/clients.$clientId.profile.tsx" },
];
const journey = (title: string, on: string[], status = "passed"): Proof["journeys"][number] => ({
  title,
  file: "tests/e2e/clients.spec.ts",
  status,
  shots: on.map((screen, at) => ({ name: `step-${at}`, file: `runs/x/0${at}.png`, screen })),
});

describe("what a proof is missing", () => {
  it("nothing, when every journey passed with a screenshot and every screen is in one", () => {
    const proof = { journeys: [journey("adds a client", ["/clients", "/clients/7f3a/profile"])] };
    expect(problems(proof, screens)).toEqual([]);
  });

  it("a journey that passed without a screenshot", () => {
    const proof = {
      journeys: [
        journey("adds a client", ["/clients", "/clients/7f3a/profile"]),
        journey("renames a client", []),
      ],
    };
    expect(problems(proof, screens)).toEqual([
      'A journey passed without a screenshot: "renames a client" (tests/e2e/clients.spec.ts). Call shot("<name>") at each step a person would look at.',
    ]);
  });

  it("a journey that was skipped or failed, whose screenshots then show no screen", () => {
    const proof = {
      journeys: [
        journey("adds a client", ["/clients"]),
        journey("edits a profile", ["/clients/7f3a/profile"], "skipped"),
      ],
    };
    expect(problems(proof, screens)).toEqual([
      'A journey didn\'t pass: "edits a profile" (tests/e2e/clients.spec.ts) ended as skipped. Every journey runs and passes; none is skipped.',
      "No journey shows the screen /clients/$clientId/profile (src/routes/_app/clients.$clientId.profile.tsx). Take a shot on it in the journey that uses it, or write that journey.",
    ]);
  });

  it("a screen no journey took a screenshot on", () => {
    const proof = { journeys: [journey("adds a client", ["/clients"])] };
    expect(problems(proof, screens)).toEqual([
      "No journey shows the screen /clients/$clientId/profile (src/routes/_app/clients.$clientId.profile.tsx). Take a shot on it in the journey that uses it, or write that journey.",
    ]);
  });

  it("a run in which no journey ran", () => {
    expect(problems({ journeys: [] }, [])).toEqual(["No journey ran, so nothing is shown."]);
  });
});
