// Writes src/data/database.types.ts from the migrations: node scripts/types.ts, after changing one.
import { writeFileSync } from "node:fs";

import { destroy, run, start, supabaseSays } from "./stack.ts";

start();
try {
  const types = supabaseSays(["gen", "types", "typescript", "--local"]);
  if (!types.ok) throw new Error("supabase gen types failed");
  writeFileSync("src/data/database.types.ts", types.out);
  run(process.execPath, [
    "node_modules/prettier/bin/prettier.cjs",
    "--write",
    "src/data/database.types.ts",
  ]);
} finally {
  destroy();
}
