// Rows for migrations to run over. Production's tables are never empty when a later migration
// meets them, so a table a migration makes has rows from that moment, in
// supabase/rows/<migration>.sql, written for the tables as that migration left them. The check
// builds its database from the migrations with each one's rows put in right after it, so a
// migration that can't carry the rows before it fails on apply.
//
// Only Node's built-ins are imported here: the check runs before the install.

export type Migration = { name: string; sql: string; rows: string | null };

const withoutComments = (sql: string) =>
  sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** The tables in `public` a migration creates. */
export function tablesMade(sql: string): string[] {
  const made = withoutComments(sql).matchAll(
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:"?public"?\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi,
  );
  return [...made].flatMap((match) => (match[1] ? [match[1].toLowerCase()] : []));
}

const hasRowsFor = (rows: string, table: string) =>
  new RegExp(String.raw`\binsert\s+into\s+(?:"?public"?\s*\.\s*)?"?${table}"?[\s(]`, "i").test(
    withoutComments(rows),
  );

/** One line for each table a migration makes without rows, naming the file that needs them. */
export function rowsMissing(migrations: Migration[]): string[] {
  return migrations.flatMap((migration) =>
    tablesMade(migration.sql)
      .filter((table) => migration.rows === null || !hasRowsFor(migration.rows, table))
      .map(
        (table) =>
          `${migration.name} makes the table ${table} with no rows for later migrations to run over. Add an "insert into public.${table}" to supabase/rows/${migration.name}.sql, written as the app would have made the row right after this migration.`,
      ),
  );
}

/** A migration's version: the digits its name starts with. */
const version = (name: string) => /^(\d+)_/.exec(name)?.[1] ?? null;

/**
 * The files the database is built from, in the order they run: each migration, then its rows as a
 * migration of their own, one second later. Throws, naming the fix, when a migration's name has
 * no version or leaves no second for the rows before the next one.
 */
export function withRows(migrations: Migration[]): { file: string; sql: string }[] {
  for (const { name } of migrations) {
    if (version(name) === null) {
      throw new Error(
        `supabase/migrations/${name}.sql has no version. Name a migration <yyyymmddhhmmss>_<what it does>.sql.`,
      );
    }
  }
  const ordered = [...migrations].sort((a, b) => a.name.localeCompare(b.name));
  return ordered.flatMap((migration, at) => {
    const files = [{ file: `${migration.name}.sql`, sql: migration.sql }];
    if (migration.rows === null) return files;
    const after = String(BigInt(version(migration.name) ?? "0") + 1n);
    const next = ordered[at + 1];
    if (next && BigInt(version(next.name) ?? "0") <= BigInt(after)) {
      throw new Error(
        `${next.name} comes less than two seconds after ${migration.name}, which leaves no room for that one's rows to go in between. Give ${next.name} a later time.`,
      );
    }
    return [...files, { file: `${after}_rows_after_${migration.name}.sql`, sql: migration.rows }];
  });
}
