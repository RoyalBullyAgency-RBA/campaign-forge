// Rows for migrations to run over. A table a migration makes needs rows from that moment, in
// supabase/rows/<migration>.sql: production's tables are never empty when a later migration meets
// them. The check builds its database from the migrations with each one's rows put in right after
// it, so a migration that can't carry old rows fails, and every test runs beside rows older than
// the newest migration.

export type Migration = { name: string; sql: string; rows: string | null };

const withoutComments = (sql: string) =>
  sql.replace(/--.*$/gm, "").replace(/\/\*[\s\S]*?\*\//g, "");

/** The tables in `public` a migration creates. */
export function tablesMade(sql: string): string[] {
  const made = withoutComments(sql).matchAll(
    /\bcreate\s+table\s+(?:if\s+not\s+exists\s+)?(?:public\s*\.\s*)?"?([a-z_][a-z0-9_]*)"?\s*\(/gi,
  );
  return [...made].flatMap((match) => (match[1] ? [match[1]] : []));
}

const hasRowsFor = (rows: string, table: string) =>
  new RegExp(String.raw`\binsert\s+into\s+(?:public\s*\.\s*)?"?${table}"?[\s(]`, "i").test(
    withoutComments(rows),
  );

/** One line for each table made without rows, naming the file that needs them. */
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

const version = (name: string) => name.split("_")[0] ?? "";

/**
 * The files the database is built from, in the order they run: each migration, then its rows as a
 * step of their own, one second later. Throws when a migration leaves no second for its rows.
 */
export function withRows(migrations: Migration[]): { file: string; sql: string }[] {
  const ordered = [...migrations].sort((a, b) => a.name.localeCompare(b.name));
  return ordered.flatMap((migration, index) => {
    const files = [{ file: `${migration.name}.sql`, sql: migration.sql }];
    if (migration.rows === null) return files;
    const after = String(BigInt(version(migration.name)) + 1n);
    const next = ordered[index + 1];
    if (next && version(next.name) <= after) {
      throw new Error(
        `${next.name} comes less than two seconds after ${migration.name}, which leaves no room for that one's rows to go in between. Give ${next.name} a later time.`,
      );
    }
    return [...files, { file: `${after}_rows_after_${migration.name}.sql`, sql: migration.rows }];
  });
}
