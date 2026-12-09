// Each outside contact goes through its door: reaching past it fails with a message naming the
// door, however it's spelled, and the door itself may use it.
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";

import doors, { DOORS } from "../../eslint-rules/doors.js";

async function failures(code: string, filePath: string) {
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
  const [result] = await eslint.lintText(code, { filePath });
  return result?.messages.map((message) => message.message) ?? [];
}

const door = (name: string) => {
  const found = DOORS.find((each) => each.name === name);
  if (!found) throw new Error(`No door named ${name}`);
  return found.message;
};

type Case = { door: string; fails: [string, string][]; passes: [string, string][] };

const cases: Case[] = [
  {
    door: "database",
    fails: [
      ['import { createClient } from "@supabase/supabase-js";', "src/functions/leads.ts"],
      ['const supabase = await import("@supabase/supabase-js");', "src/routes/index.tsx"],
    ],
    passes: [['import { createClient } from "@supabase/supabase-js";', "src/server/db.ts"]],
  },
  {
    door: "server-only code",
    fails: [
      ['import { dbAs } from "@/server/db";', "src/routes/index.tsx"],
      ['import { serverEnv } from "../server/env";', "src/lib/leads.ts"],
    ],
    passes: [
      ['import { dbAs } from "@/server/db";', "src/functions/leads.ts"],
      ['import { serverEnv } from "./env";', "src/server/db.ts"],
    ],
  },
  {
    door: "secrets",
    fails: [
      ['const key = process.env["API_KEY"];', "src/server/db.ts"],
      ["const { env } = process;", "src/functions/leads.ts"],
    ],
    passes: [['const url = process.env["SUPABASE_URL"];', "src/server/env.ts"]],
  },
  {
    door: "network",
    fails: [
      ['await fetch("https://api.example.com/v1");', "src/functions/leads.ts"],
      ['await globalThis.fetch("https://api.example.com/v1");', "src/server/db.ts"],
      ["const { fetch: get } = window;", "src/routes/index.tsx"],
      ["const call = fetch;", "src/lib/leads.ts"],
    ],
    passes: [
      ['await fetch("https://api.example.com/v1");', "src/server/services/example.ts"],
      ["const fetch = (path: string) => path; fetch('/x');", "src/lib/leads.ts"],
    ],
  },
  {
    door: "clock",
    fails: [
      ["const at = new Date();", "src/functions/leads.ts"],
      ["const ms = Date.now();", "src/routes/index.tsx"],
    ],
    passes: [
      ["export const now = () => new Date();", "src/lib/clock.ts"],
      ['const at = new Date("2026-01-01T00:00:00Z");', "src/lib/leads.ts"],
    ],
  },
  {
    door: "time format",
    fails: [
      ["const day = at.toLocaleDateString();", "src/routes/index.tsx"],
      ['const day = new Intl.DateTimeFormat("en-US").format(at);', "src/lib/leads.ts"],
      ['import { format } from "date-fns";', "src/lib/leads.ts"],
    ],
    passes: [
      ['const day = new Intl.DateTimeFormat("en-US").format(at);', "src/lib/time.ts"],
      ['import { formatDay } from "@/lib/time";', "src/routes/index.tsx"],
    ],
  },
];

describe("doors", () => {
  for (const { door: name, fails, passes } of cases) {
    describe(name, () => {
      it.each(fails)("fails %s in %s", async (code, file) => {
        expect(await failures(code, file)).toContain(door(name));
      });
      it.each(passes)("passes %s in %s", async (code, file) => {
        expect(await failures(code, file)).toEqual([]);
      });
    });
  }

  it("fails an import whose path is worked out as the code runs", async () => {
    expect(await failures("await import(`@supabase/${name}`);", "src/lib/leads.ts")).toEqual([
      "Import from a path written out as text, so lint can see which door it goes through.",
    ]);
  });
});
