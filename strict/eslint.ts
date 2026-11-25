import { failure, parseJson, repoPath, runPackage } from "./process.ts";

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
export async function eslint(baseline: string, { prune }: { prune: boolean }): Promise<FileResult[]> {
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
