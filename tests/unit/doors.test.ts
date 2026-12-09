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
    door: "clock",
    code: "const t = Date.now();",
    outside: "src/components/app/ui.tsx",
    inside: "src/lib/clock.ts",
  },
  {
    door: "time format",
    code: "const day = at.toLocaleDateString();",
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

  // The same reach, spelled another way. Each of these got through the rule once.
  const spellings: { door: string; code: string; file: string }[] = [
    { door: "clock", code: "const t = new Date();", file: "src/components/app/ui.tsx" },
    { door: "clock", code: "const t = performance.now();", file: "src/components/app/ui.tsx" },
    { door: "clock", code: "const t = globalThis.Date.now();", file: "src/components/app/ui.tsx" },
    {
      door: "time format",
      code: 'const text = new Intl.DateTimeFormat("en-US").format(at);',
      file: "src/components/app/ui.tsx",
    },
    {
      door: "time format",
      code: 'import { format } from "date-fns";',
      file: "src/components/app/ui.tsx",
    },
    {
      door: "network",
      code: 'await globalThis.fetch("https://x.test");',
      file: "src/data/voices.ts",
    },
    {
      door: "network",
      code: 'await window["fetch"]("https://x.test");',
      file: "src/data/voices.ts",
    },
    { door: "network", code: "const send = fetch;", file: "src/data/voices.ts" },
    { door: "network", code: "const { fetch: send } = globalThis;", file: "src/data/voices.ts" },
    { door: "network", code: 'new WebSocket("wss://x.test");', file: "src/data/voices.ts" },
    {
      door: "secrets",
      code: 'const key = process["env"]["KEY"];',
      file: "src/server/elevenlabs.ts",
    },
    { door: "secrets", code: "const { env } = process;", file: "src/server/elevenlabs.ts" },
    { door: "public settings", code: "const { env } = import.meta;", file: "src/data/clients.ts" },
    {
      door: "database",
      code: 'const supabase = await import("@supabase/supabase-js");',
      file: "src/components/app/Clients.tsx",
    },
    {
      door: "database",
      code: 'export { createClient } from "@supabase/supabase-js";',
      file: "src/data/clients.ts",
    },
    {
      door: "server-only code",
      code: 'import { speak } from "../../server/elevenlabs";',
      file: "src/components/app/People.tsx",
    },
    {
      door: "server functions",
      code: 'import { sayLine } from "../../functions/voices.functions";',
      file: "src/components/app/People.tsx",
    },
  ];
  for (const s of spellings) {
    it(`${s.door}: also fails ${s.code}`, async () => {
      expect(await messages(s.code, s.file)).toEqual([message(s.door)]);
    });
  }

  it("fails an import whose path is worked out as the code runs", async () => {
    expect(
      await messages("const m = await import(name);", "src/components/app/People.tsx"),
    ).toEqual([
      "Import from a path written out as text, so lint can see which door it goes through.",
    ]);
  });

  it("passes the same names when they aren't the platform's", async () => {
    const own = [
      "export function send(fetch: () => void) {\n  fetch();\n}",
      "declare const handler: { fetch: () => void };\nhandler.fetch();",
      'import { serverEnv } from "./env";\nexport const key = serverEnv();',
    ];
    for (const code of own) expect(await messages(code, "src/server/voices.ts")).toEqual([]);
  });

  it("lets a dated Date through: only the current time goes through the clock", async () => {
    expect(
      await messages('const d = new Date("2026-01-01");', "src/components/app/ui.tsx"),
    ).toEqual([]);
  });
});
