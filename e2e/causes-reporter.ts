import { relative } from "node:path";
import type { Reporter, TestCase, TestResult } from "@playwright/test/reporter";

const SHOWN = 5;
const LINES = 5;
const escapeCodes = new RegExp(String.raw`\u001b\[[0-9;]*m`, "g");

/** Ends the output with each failed test and its cause, which the list before it can be pages away from. */
export default class CausesReporter implements Reporter {
  readonly #failures: string[] = [];

  onTestEnd(test: TestCase, { errors }: TestResult): void {
    if (test.outcome() !== "unexpected") return;
    // What the fake did not know, or the page printed, is the last error. The one before it may only follow from it.
    const causes = [...new Set([errors.at(-1), errors[0]])].map(
      (error) => error?.message ?? "expected to fail, but passed",
    );
    const lines = causes.flatMap((cause) =>
      cause
        .replace(escapeCodes, "")
        .split("\n")
        .filter((line) => line.trim() !== "")
        .slice(0, LINES),
    );
    const title = test.titlePath().slice(3).join(" › ");
    const place = `${relative(process.cwd(), test.location.file)}:${String(test.location.line)}`;
    this.#failures.push([`${title} (${place})`, ...lines].join("\n    "));
  }

  onEnd(): void {
    if (this.#failures.length === 0) return;
    const shown = this.#failures.slice(0, SHOWN);
    console.log(`\nCauses\n  ${shown.join("\n  ")}`);
    if (this.#failures.length > shown.length) console.log(`  and ${String(this.#failures.length - shown.length)} more`);
  }

  printsToStdio(): boolean {
    return false;
  }
}
