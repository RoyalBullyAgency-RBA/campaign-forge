// Writes .proof/proof.json after the journeys run: each journey's title, how it ended, and its
// screenshots in order. The shot fixture in tests/e2e/helpers.ts hands each journey's list over
// as an attachment named "proof".
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";

import { type Proof } from "./proof";

export const PROOF_DIR = ".proof";

const Taken = z.array(z.object({ name: z.string(), file: z.string(), screen: z.string() }));
const slashes = (path: string) => path.split("\\").join("/");

export default class ProofReporter implements Reporter {
  private readonly journeys: Proof["journeys"] = [];

  onTestEnd(test: TestCase, result: TestResult) {
    const handed = result.attachments.find((item) => item.name === "proof")?.body;
    const taken = handed ? Taken.parse(JSON.parse(handed.toString("utf8"))) : [];
    this.journeys.push({
      title: test.title,
      file: slashes(relative(process.cwd(), test.location.file)),
      status: result.status,
      shots: taken.map((shot) => ({
        name: shot.name,
        file: slashes(relative(join(process.cwd(), PROOF_DIR), shot.file)),
        screen: shot.screen,
      })),
    });
  }

  onEnd() {
    mkdirSync(PROOF_DIR, { recursive: true });
    const proof: Proof = { journeys: this.journeys };
    writeFileSync(join(PROOF_DIR, "proof.json"), `${JSON.stringify(proof, null, 2)}\n`);
  }

  printsToStdio() {
    return false;
  }
}
