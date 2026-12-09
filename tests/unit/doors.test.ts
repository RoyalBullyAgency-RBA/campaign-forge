// Each door's lint rule fails code that reaches past it, and passes the door itself.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import doors, { DOORS } from "../../eslint-rules/doors.js";

const eslint = new ESLint({
  overrideConfigFile: true,
  overrideConfig: [
    {
      files: ["**/*.{ts,tsx}"],
      languageOptions: { parser: tseslint.parser },
      plugins: { doors },
      rules: { "doors/only-through-door": "error" },
    },
  ],
});

async function messages(code: string, file: string) {
  const [result] = await eslint.lintText(code, { filePath: file });
  return result?.messages.map((m) => m.message) ?? [];
}

const message = (name: string) => DOORS.find((d) => d.name === name)?.message;

const cases: { door: string; code: string; outside: string; inside: string }[] = [
  {
    door: "database",
    code: 'import { createClient } from "@supabase/supabase-js";',
    outside: "src/components/app/Clients.tsx",
    inside: "src/data/supabase.ts",
  },
  {
    door: "server functions",
    code: 'import { sayLine } from "@/functions/voices.functions";',
    outside: "src/components/app/People.tsx",
    inside: "src/data/voices.ts",
  },
  {
    door: "server-only code",
    code: 'import { speak } from "@/server/elevenlabs";',
    outside: "src/data/voices.ts",
    inside: "src/functions/voices.functions.ts",
  },
  {
    door: "secrets",
    code: 'const key = process.env["ELEVENLABS_API_KEY"];',
    outside: "src/server/elevenlabs.ts",
    inside: "src/server/env.ts",
  },
  {
    door: "public settings",
    code: "const url = import.meta.env.VITE_SUPABASE_URL;",
    outside: "src/data/clients.ts",
    inside: "src/data/supabase.ts",
  },
  {
    door: "network",
    code: 'await fetch("https://api.elevenlabs.io/v2/voices");',
    outside: "src/data/voices.ts",
    inside: "src/server/elevenlabs.ts",
  },
  {
    door: "clock (now)",
    code: "const t = Date.now();",
    outside: "src/components/app/ui.tsx",
    inside: "src/lib/clock.ts",
  },
  {
    door: "clock (new Date)",
    code: "const t = new Date();",
    outside: "src/components/app/ui.tsx",
    inside: "src/lib/clock.ts",
  },
];

describe("doors", () => {
  it("has a case here for every door", () => {
    expect(cases.map((c) => c.door).sort()).toEqual(DOORS.map((d) => d.name).sort());
  });

  for (const c of cases) {
    it(`${c.door}: fails outside the door and names it, passes inside`, async () => {
      expect(await messages(c.code, c.outside)).toEqual([message(c.door)]);
      expect(await messages(c.code, c.inside)).toEqual([]);
    });
  }

  it("lets a dated Date through: only the current time goes through the clock", async () => {
    expect(
      await messages('const d = new Date("2026-01-01");', "src/components/app/ui.tsx"),
    ).toEqual([]);
  });
});
