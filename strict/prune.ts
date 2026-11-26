// Moves the baseline entries of renamed files and lowers what has been fixed. It never raises a count above what the
// default branch allows. Each entry is written at its file's path, with a "$id" where the file's name is not its path.
// Usage: pnpm strict:prune
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { allowedCounts, baselinePath, compareWithDefaultBranch, mergeFirst, readEntries } from "./baseline.ts";
import { eslintWith } from "./eslint.ts";
import { root, writeDenoTypes } from "./process.ts";

if (process.argv.length > 2) {
  console.error("pnpm strict:prune takes no arguments: it always prunes the whole baseline");
  process.exit(2);
}

const { ceiling, committed, raised, names, unrecorded, replaced, behind } = await compareWithDefaultBranch(readEntries());
for (const [file, target] of unrecorded) console.log(`${file} is now ${target}`);
for (const file of replaced) console.log(`${file} was replaced by another file`);
if (raised.length > 0 && behind) throw new Error(mergeFirst);

await writeDenoTypes();
// At the files' paths, and never above what the default branch allows.
const { results, pruned } = await eslintWith(allowedCounts(ceiling, committed), { prune: true });
const unreadable = results.filter((result) => result.unreadable).map(({ file }) => file);
if (unreadable.length > 0) throw new Error(`ESLint could not read ${unreadable.join(", ")}`);
// ESLint keeps the entries of files it no longer finds.
const linted = new Set(results.map(({ file }) => file));
const kept = Object.entries(pruned)
  .filter(([file]) => linted.has(file))
  .map(([file, rules]): [string, unknown] => {
    const name = names.get(file);
    return [file, name === undefined || name === file ? rules : { $id: name, ...(rules as object) }];
  });
// As ESLint writes it.
writeFileSync(join(root, baselinePath), JSON.stringify(Object.fromEntries(kept), null, 2));
