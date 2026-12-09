// The check's last step: holds what the journeys left in .proof/proof.json to the proof rules.
//   node tests/proof/check.ts
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

import { PROOF_DIR, Proof, problems, screensOf, type Screen } from "./proof.ts";

const ROUTES = "src/routes";

function screens(): Screen[] {
  const files = readdirSync(ROUTES, { recursive: true, encoding: "utf8" })
    .map((file) => file.split("\\").join("/"))
    .sort();
  return screensOf(
    files
      .filter((file) => /\.tsx?$/.test(file))
      .map((file) => ({ file, text: readFileSync(join(ROUTES, file), "utf8") })),
  );
}

function left(): Proof | null {
  const file = join(PROOF_DIR, "proof.json");
  if (!existsSync(file)) return null;
  return Proof.parse(JSON.parse(readFileSync(file, "utf8")));
}

/** A screenshot proof.json lists has to be there: a list of pictures nobody can open shows nothing. */
const lost = (proof: Proof) =>
  proof.journeys
    .flatMap((journey) => journey.shots)
    .filter((shot) => !existsSync(join(PROOF_DIR, shot.file)))
    .map(
      (shot) =>
        `A screenshot is listed but isn't there: ${PROOF_DIR}/${shot.file}. Run the journeys again.`,
    );

const proof = left();
const all = screens();
const found = proof
  ? [...problems(proof, all), ...lost(proof)]
  : [
      `There is no ${PROOF_DIR}/proof.json to read. The journeys write it: run the check, node scripts/check.ts.`,
    ];

if (found.length > 0) {
  for (const line of found) console.error(`proof: ${line}`);
  process.exitCode = 1;
} else if (proof) {
  const shots = proof.journeys.reduce((sum, journey) => sum + journey.shots.length, 0);
  console.log(
    `proof: ${proof.journeys.length} journeys, ${shots} screenshots, ${all.length} screens shown.`,
  );
}
