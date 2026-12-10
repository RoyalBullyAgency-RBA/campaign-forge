// Doors: each kind of outside contact has one module it goes through. `doors/only-through-door`
// fails anything in src/ that reaches past its door, and its message names the door.
//
// A door is found in one or more of three ways, so another spelling of the same reach fails too:
//   module    where an import lands once its path is worked out, so "../server/db" is "src/server/db"
//   global    any use of a name the platform provides, so `const f = fetch` and `globalThis.fetch` are fetch
//   selector  a shape of code
import path from "node:path";

import { CLOCK_READS } from "./banned.js";

const GLOBAL_OBJECTS = ["globalThis", "window", "self", "global"];

/**
 * @typedef {{
 *   name: string,
 *   allowIn: string[],
 *   message: string,
 *   module?: (to: string) => boolean,
 *   global?: string[],
 *   selector?: string,
 * }} Door
 */

/** @type {Door[]} */
export const DOORS = [
  {
    name: "database",
    module: (to) => to.startsWith("@supabase/"),
    allowIn: ["src/server/db.ts"],
    message:
      "Only src/server/db.ts connects to the database. Read and write through a server function in src/functions/ that uses it, with must(), maybe(), ok(), everyRow() or pageOf().",
  },
  {
    name: "server-only code",
    module: (to) => to.startsWith("src/server/"),
    allowIn: ["src/server/", "src/functions/"],
    message:
      "src/server/ holds the database and the secrets, and never reaches the browser. Reach it through a server function in src/functions/ (createServerFn).",
  },
  {
    name: "secrets",
    global: ["process"],
    allowIn: ["src/server/env.ts"],
    message:
      "Read the server's settings and secrets through serverEnv() in src/server/env.ts, which checks they're set. Add a new one to its schema there.",
  },
  {
    name: "network",
    global: ["fetch", "XMLHttpRequest", "WebSocket", "EventSource"],
    allowIn: ["src/server/services/"],
    message:
      "Each outside service has one door, src/server/services/<service>.ts, and a fake in tests/fakes/ that tests and `node scripts/dev.ts` point it at. Call the service through its door.",
  },
  {
    name: "clock",
    selector: CLOCK_READS.join(", "),
    // False alarm: src/lib/error-capture.ts is Lovable's, and stamps the errors it holds for its
    // own five-second window. No app logic reads that time.
    allowIn: ["src/lib/clock.ts", "src/lib/error-capture.ts"],
    message:
      "Only src/lib/clock.ts reads the time. Take the time as an argument (a Date or a Clock), and have the entry point pass now() from src/lib/clock.ts, so tests can give the time they want.",
  },
  {
    name: "time format",
    selector: [
      "CallExpression[callee.property.name=/^toLocale(Date|Time)?String$/]",
      "MemberExpression[object.name='Intl'][property.name=/^(DateTimeFormat|RelativeTimeFormat|DurationFormat)$/]",
    ].join(", "),
    module: (to) => /^(date-fns|dayjs|moment|luxon)(\/|$)/.test(to),
    // False alarm: src/components/ui/calendar.tsx is shadcn's date picker. It labels the days it
    // made itself, in the browser's own zone, which is the zone the person is picking in.
    allowIn: ["src/lib/time.ts", "src/components/ui/calendar.tsx"],
    message:
      "Write a time with formatMoment() or formatDay() from src/lib/time.ts, in the time zone you're given, so the server's page and the browser's say the same.",
  },
];

const COMPUTED_IMPORT =
  "Import from a path written out as text, so lint can see which door it goes through.";

const allowed = (file, allowIn) =>
  allowIn.some((p) => (p.endsWith("/") ? file.startsWith(p) : file === p));

/** Where an import lands: a path from the repo's root for the app's own files, else the package. */
function landsOn(source, file) {
  if (source.startsWith("@/")) return `src/${source.slice(2)}`;
  if (source.startsWith(".")) return path.posix.join(path.posix.dirname(file), source);
  return source;
}

/** The text of an import's path, or null when it's worked out as the code runs. */
function written(node) {
  if (node.type === "Literal" && typeof node.value === "string") return node.value;
  if (node.type === "TemplateLiteral" && node.expressions.length === 0) {
    return node.quasis[0]?.value.cooked ?? null;
  }
  return null;
}

/** A name read off the global object: globalThis.fetch, window["fetch"]. */
function propertyName(node) {
  if (!node.computed && node.property.type === "Identifier") return node.property.name;
  if (node.computed) return written(node.property);
  return null;
}

export default {
  rules: {
    "only-through-door": {
      meta: { type: "problem", schema: [] },
      create(context) {
        const file = path.relative(context.cwd, context.filename).split(path.sep).join("/");
        const closed = DOORS.filter((door) => !allowed(file, door.allowIn));
        const modules = closed.filter((door) => "module" in door);
        const globals = closed.filter((door) => "global" in door);
        const doorOf = (name) => globals.find((door) => door.global.includes(name));

        const imports = (source) => {
          if (!source) return;
          const text = written(source);
          if (text === null) return context.report({ node: source, message: COMPUTED_IMPORT });
          const to = landsOn(text, file);
          for (const door of modules) {
            if (door.module(to)) context.report({ node: source, message: door.message });
          }
        };

        const listeners = {
          ImportDeclaration: (node) => imports(node.source),
          ExportNamedDeclaration: (node) => imports(node.source),
          ExportAllDeclaration: (node) => imports(node.source),
          ImportExpression: (node) => imports(node.source),

          MemberExpression(node) {
            if (node.object.type !== "Identifier") return;
            if (!GLOBAL_OBJECTS.includes(node.object.name)) return;
            const name = propertyName(node);
            const door = name === null ? undefined : doorOf(name);
            if (door) context.report({ node, message: door.message });
          },
          // const { fetch } = globalThis
          VariableDeclarator(node) {
            if (node.init?.type !== "Identifier" || !GLOBAL_OBJECTS.includes(node.init.name)) {
              return;
            }
            if (node.id.type !== "ObjectPattern") return;
            for (const property of node.id.properties) {
              if (property.type !== "Property" || property.key.type !== "Identifier") continue;
              const door = doorOf(property.key.name);
              if (door) context.report({ node: property, message: door.message });
            }
          },
          // Every use of the platform's own name, whatever is done with it: called, renamed, passed on.
          "Program:exit"() {
            for (const scope of context.sourceCode.scopeManager.scopes) {
              for (const reference of scope.references) {
                const variable = reference.resolved;
                const platform =
                  !variable || (variable.scope.type === "global" && variable.defs.length === 0);
                const door = platform ? doorOf(reference.identifier.name) : undefined;
                if (door) context.report({ node: reference.identifier, message: door.message });
              }
            }
          },
        };

        for (const door of closed) {
          if ("selector" in door) {
            listeners[door.selector] = (node) => context.report({ node, message: door.message });
          }
        }
        return listeners;
      },
    },
  },
};
