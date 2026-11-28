// Every spec the fake run runs is in e2e/spec-map.ts, so the check knows what each can be affected by.
import { expect, test } from "vitest";
import { mapProblems, worktreeFiles, type SpecMap } from "../strict/e2e-specs.ts";
import { specMap } from "./spec-map.ts";

test("every spec of the fake run is in the map, and every path in it names a file", () => {
  expect(mapProblems(specMap, worktreeFiles(process.cwd()))).toEqual([]);
});

// Pages a spec reaches by clicking or by a seeded path, which a look for the routes it opens by name can miss.
test.each<[keyof SpecMap["specs"], string, string]>([
  ["e2e/publishing.spec.ts", "src/pages/user/CampaignAssetDetailPage.tsx", "it publishes from a campaign's asset"],
  ["e2e/team.spec.ts", "src/pages/auth/LoginPage.tsx", "an invited visitor signs in"],
  ["e2e/library.spec.ts", "src/pages/user/CampaignDetailPage.tsx", "the dashboard opens a campaign"],
])("%s covers %s: %s", (spec, page) => {
  expect(specMap.specs[spec]?.some((entry) => entry === page || (entry.endsWith("/") && page.startsWith(entry)))).toBe(true);
});
