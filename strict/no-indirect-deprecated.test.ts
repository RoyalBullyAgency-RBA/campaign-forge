// Lints samples with the rule, typed as the repo's Node files are.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, test } from "vitest";
import { plugin } from "./no-indirect-deprecated.ts";

const eslint = new ESLint({
  cwd: import.meta.dirname,
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.ts"],
      languageOptions: {
        parser: tseslint.parser,
        parserOptions: {
          projectService: { allowDefaultProject: ["*.ts"], defaultProject: "tsconfig.node.json" },
          tsconfigRootDir: import.meta.dirname,
        },
      },
      plugins: { strict: plugin },
      rules: { "strict/no-indirect-deprecated": "error" },
    },
  ],
});

/** What the rule reports in `code`, as line and message. */
async function reports(code: string): Promise<[number, string][]> {
  const [result] = await eslint.lintText(`import module from "node:module";\n${code}\n`, { filePath: "sample.ts" });
  return (result?.messages ?? []).map(({ line, message }) => [line, message]);
}

const registerDeprecated = "`register` is deprecated (Use `module.registerHooks()` instead.)";

test.each([
  ['Reflect.get(module, "register");', "Reflect.get"],
  ['Reflect.apply(Reflect.get(module, "register") as (url: string) => unknown, module, ["data:,"]);', "Reflect.get"],
  ['const name = "register";\nReflect.get(module, name);', "Reflect.get"],
  ['Reflect.get(module, Math.random() > 0.5 ? "register" : "registerHooks");', "Reflect.get"],
  ['Reflect.getOwnPropertyDescriptor(module, "register");', "Reflect.getOwnPropertyDescriptor"],
  ['Object.getOwnPropertyDescriptor(module, "register");', "Object.getOwnPropertyDescriptor"],
])("reading a deprecated property by name fires: %s", async (code, reader) => {
  const found = await reports(code);
  expect(found).toHaveLength(1);
  const [[line, message] = [0, ""]] = found;
  expect(line).toBe(code.split("\n").length + 1);
  expect(message).toContain(`${registerDeprecated}, and ${reader} hides that from @typescript-eslint/no-deprecated`);
});

test.each([
  ['Reflect.get(module, "registerHooks");'],
  ['Reflect.get(process, "binding");'],
  ["const name: string = String(Date.now());\nReflect.get(module, name);"],
  ['Reflect.has(module, "register");'],
])("reading a property that is not deprecated, or by a name not known, passes: %s", async (code) => {
  expect(await reports(code)).toEqual([]);
});
