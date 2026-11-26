import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { formatBaseline, type Counts, type Found } from "./baseline.ts";
import { failure, parseJson, readIfPresent, repoPath, runPackage } from "./process.ts";

interface Message {
  ruleId: string | null;
  severity: number;
  fatal?: boolean;
  message: string;
  line?: number;
  column?: number;
}

export interface FileResult {
  file: string;
  /** What the baseline does not cover. */
  messages: Message[];
  /** Every problem per rule, whether or not the baseline covers it. */
  counts: Map<string, number>;
  /** The file could not be parsed, so its counts mean nothing. */
  unreadable: boolean;
}

/** `baseline` is a file in the format of ESLint's bulk suppressions. With `prune`, ESLint rewrites that file. */
export async function eslint(baseline: string, { prune = false } = {}): Promise<FileResult[]> {
  const output = await runPackage("eslint/bin/eslint.js", [
    ...["--config", "strict/eslint.config.js", "--format", "json", "--max-warnings", "0", "--no-warn-ignored"],
    ...["--suppressions-location", baseline, "--pass-on-unpruned-suppressions"],
    ...(prune ? ["--prune-suppressions"] : []),
    ".",
  ]);
  const report = parseJson(output) as { filePath: string; messages: Message[]; suppressedMessages: Message[] }[];
  if (output.status !== 0 && !(output.status === 1 && report.some(({ messages }) => messages.length > 0))) {
    throw failure(output);
  }
  return report.map(({ filePath, messages, suppressedMessages }) => {
    const counts = new Map<string, number>();
    for (const { ruleId, severity } of [...messages, ...suppressedMessages]) {
      if (ruleId !== null && severity === 2) counts.set(ruleId, (counts.get(ruleId) ?? 0) + 1);
    }
    return {
      file: repoPath(filePath),
      messages,
      counts,
      unreadable: messages.some(({ fatal }) => fatal === true),
    };
  });
}

/**
 * ESLint with these counts as its baseline, in a copy, so that it never writes the committed one. With `prune`, also
 * what ESLint's prune left of the counts, as it writes them.
 */
export async function eslintWith(counts: Counts, { prune = false } = {}) {
  const directory = mkdtempSync(join(tmpdir(), "strict-"));
  try {
    const copy = join(directory, "baseline.json");
    writeFileSync(copy, formatBaseline(counts));
    const results = await eslint(copy, { prune });
    return { results, pruned: prune ? (JSON.parse(readIfPresent(copy) ?? "") as Record<string, unknown>) : {} };
  } finally {
    rmSync(directory, { recursive: true });
  }
}

/** The counts per file and rule, as the baseline compares them. */
export function found(results: FileResult[]): Found {
  return {
    actual: new Map(results.map(({ file, counts }) => [file, counts])),
    unreadable: new Set(results.filter(({ unreadable }) => unreadable).map(({ file }) => file)),
  };
}
