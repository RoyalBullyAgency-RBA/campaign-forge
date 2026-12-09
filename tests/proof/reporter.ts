// Writes .proof/proof.json once the journeys end: each journey's title, how it ended, and its
// screenshots in order. The shot fixture in tests/e2e/fixtures.ts hands each journey's list over
// as an attachment named "proof".
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { z } from "zod";

import { PROOF_DIR, Shot, type Proof } from "./proof.ts";

const slashes = (path: string) => path.split("\\").join("/");

export default class ProofReporter implements Reporter {
  private readonly journeys: Proof["journeys"] = [];

  /** An earlier run's list goes first, so the check never reads it as this run's. */
  onBegin() {
    rmSync(join(PROOF_DIR, "proof.json"), { force: true });
  }

  onTestEnd(test: TestCase, result: TestResult) {
    const handed = result.attachments.find((item) => item.name === "proof")?.body;
    const taken = handed ? z.array(Shot).parse(JSON.parse(handed.toString("utf8"))) : [];
    this.journeys.push({
      title: test.title,
      file: slashes(relative(process.cwd(), test.location.file)),
      status: result.status,
      shots: taken.map((shot) => ({
        ...shot,
        file: slashes(relative(join(process.cwd(), PROOF_DIR), shot.file)),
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
