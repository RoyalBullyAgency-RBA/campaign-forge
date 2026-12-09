// "Doors": each kind of outside contact has one module it must go through. The lint rule
// `doors/only-through-door` fails anything that reaches past its door, and its message names the door.
import path from "node:path";

/** @type {{ name: string, selector: string, allowIn: string[], message: string }[]} */
export const DOORS = [
  {
    name: "database",
    selector: "ImportDeclaration[source.value='@supabase/supabase-js']",
    allowIn: ["src/data/supabase.ts"],
    message:
      "Read and write data through the functions in src/data/ (clients.ts, team.ts). Only src/data/supabase.ts connects to Supabase.",
  },
  {
    name: "server functions",
    selector: "ImportDeclaration[source.value=/^@.functions./]",
    allowIn: ["src/data/voices.ts"],
    message:
      "Call the server through src/data/ (voices go through src/data/voices.ts), so every caller gets the same checks.",
  },
  {
    name: "server-only code",
    selector: "ImportDeclaration[source.value=/^@.server./]",
    allowIn: ["src/server/", "src/functions/"],
    message:
      "src/server/ holds the ElevenLabs key and never reaches the browser. Reach it through a server function in src/functions/.",
  },
  {
    name: "secrets",
    selector: "MemberExpression[object.name='process'][property.name='env']",
    allowIn: ["src/server/env.ts"],
    message:
      "Read server secrets through serverEnv() in src/server/env.ts, which checks they're set.",
  },
  {
    name: "public settings",
    selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
    allowIn: ["src/data/supabase.ts"],
    message: "The browser's settings are read and checked once, in src/data/supabase.ts.",
  },
  {
    name: "network",
    selector: "CallExpression[callee.name='fetch']",
    allowIn: ["src/server/elevenlabs.ts"],
    message:
      "Outside services each have one door: the database is src/data/, ElevenLabs is src/server/elevenlabs.ts.",
  },
  {
    name: "clock (now)",
    selector: "CallExpression[callee.object.name='Date'][callee.property.name='now']",
    allowIn: ["src/lib/clock.ts", "src/lib/error-capture.ts"],
    message: "Ask the clock: now() from src/lib/clock.ts, so tests can hold the time still.",
  },
  {
    name: "clock (new Date)",
    selector: "NewExpression[callee.name='Date'][arguments.length=0]",
    allowIn: ["src/lib/clock.ts", "src/lib/error-capture.ts"],
    message: "Ask the clock: now() from src/lib/clock.ts, so tests can hold the time still.",
  },
];

const allowed = (file, allowIn) =>
  allowIn.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));

export default {
  rules: {
    "only-through-door": {
      meta: { type: "problem", schema: [] },
      create(context) {
        const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");
        const listeners = {};
        for (const door of DOORS) {
          if (allowed(file, door.allowIn)) continue;
          listeners[door.selector] = (node) => context.report({ node, message: door.message });
        }
        return listeners;
      },
    },
  },
};
