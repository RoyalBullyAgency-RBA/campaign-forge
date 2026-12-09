// The check's last step: holds what the journeys left in .proof/proof.json to the proof rules.
//   bun tests/proof/check.ts
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

import { Proof, problems, screenOf, type Screen } from "./proof";

const ROUTES = "src/routes";

function screens(): Screen[] {
  const files = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
    .map((file) => file.split("\\").join("/"))
    .filter((file) => /\.tsx?$/.test(file))
    .sort();
  return files.flatMap((file) => screenOf(file, readFileSync(join(ROUTES, file), "utf8")) ?? []);
}

function proof(): Proof | null {
  try {
    return Proof.parse(JSON.parse(readFileSync(".proof/proof.json", "utf8")));
  } catch {
    return null;
  }
}

/** A screenshot proof.json lists has to be there: a list of pictures nobody can open shows nothing. */
const lost = (left: Proof) =>
  left.journeys
    .flatMap((journey) => journey.shots)
    .filter((shot) => !existsSync(join(".proof", shot.file)))
    .map(
      (shot) =>
        `A screenshot is listed but isn't there: .proof/${shot.file}. Run the journeys again.`,
    );

const left = proof();
const found = left
  ? [...problems(left, screens()), ...lost(left)]
  : [
      "There is no .proof/proof.json to read. The journeys write it: run the check, node scripts/check.ts.",
    ];

if (found.length > 0) {
  for (const line of found) console.error(`proof: ${line}`);
  process.exitCode = 1;
} else if (left) {
  const shots = left.journeys.reduce((sum, journey) => sum + journey.shots.length, 0);
  console.log(
    `proof: ${left.journeys.length} journeys, ${shots} screenshots, ${screens().length} screens shown.`,
  );
}
