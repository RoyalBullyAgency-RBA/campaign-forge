// Writes src/database.types.ts from the migrations: node scripts/types.ts, after adding one.
import { writeFileSync } from "node:fs";

import { destroy, start, supabaseSays, tool } from "./stack.ts";

const TYPES = "src/database.types.ts";

try {
  start();
  const types = supabaseSays(["gen", "types", "typescript", "--local"]);
  if (!types.ok) throw new Error("supabase gen types failed: what it printed is above.");
  writeFileSync(TYPES, types.out);
  tool("node_modules/prettier/bin/prettier.cjs", ["--write", TYPES]);
} finally {
  destroy();
}
