// No comment switches a check off.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import comments, { MESSAGE } from "../../eslint-rules/comments.js";

async function failures(code: string) {
  const eslint = new ESLint({
    overrideConfigFile: true,
    overrideConfig: [
      {
        files: ["**/*.ts"],
        languageOptions: { parser: tseslint.parser },
        plugins: { comments },
        rules: { "comments/no-switching-off": "error" },
      },
    ],
  });
  const [result] = await eslint.lintText(code, { filePath: "src/example.ts" });
  return result?.messages.map((message) => message.message) ?? [];
}

describe("no-switching-off", () => {
  it.each([
    "// @ts-ignore\nconst a: number = 'x';",
    "// @ts-expect-error\nconst a: number = 'x';",
    "// @ts-nocheck\nexport const a = 1;",
    "// prettier-ignore\nconst a  =  1;",
    "/* istanbul ignore next */\nexport const a = 1;",
    "/* v8 ignore next */\nexport const a = 1;",
  ])("fails %s", async (code) => {
    expect(await failures(code)).toEqual([MESSAGE]);
  });

  it("passes a comment that says why", async () => {
    expect(
      await failures("// The count says when the list is whole.\nexport const a = 1;"),
    ).toEqual([]);
  });
});
