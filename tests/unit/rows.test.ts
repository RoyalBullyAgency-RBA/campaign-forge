// The database is built with each migration's rows put in right after it, and a table made with
// no rows is named with the file it needs.
import { describe, expect, it } from "vitest";

import { rowsMissing, tablesMade, withRows } from "../../scripts/rows.ts";

describe("tablesMade", () => {
  it("finds the tables in public a migration creates, however they're written", () => {
    const sql = `
      create table public.leads (id uuid primary key);
      CREATE TABLE IF NOT EXISTS "notes" (id uuid);
      -- create table ignored (id int);
      create table private.secrets (id int);
    `;
    expect(tablesMade(sql)).toEqual(["leads", "notes"]);
  });
});

describe("rowsMissing", () => {
  it("names the file a table's rows go in", () => {
    const missing = rowsMissing([
      { name: "20261210120000_leads", sql: "create table public.leads (id int);", rows: null },
    ]);
    expect(missing).toEqual([
      expect.stringContaining(
        'Add an "insert into public.leads" to supabase/rows/20261210120000_leads.sql',
      ),
    ]);
  });

  it("is content when every table made has rows", () => {
    const missing = rowsMissing([
      {
        name: "20261210120000_leads",
        sql: "create table public.leads (id int);",
        rows: "insert into public.leads (id) values (1);",
      },
    ]);
    expect(missing).toEqual([]);
  });
});

describe("withRows", () => {
  it("puts each migration's rows in one second after it, in order", () => {
    const files = withRows([
      { name: "20261210130000_notes", sql: "b", rows: null },
      { name: "20261210120000_leads", sql: "a", rows: "rows of a" },
    ]);
    expect(files).toEqual([
      { file: "20261210120000_leads.sql", sql: "a" },
      { file: "20261210120001_rows_after_20261210120000_leads.sql", sql: "rows of a" },
      { file: "20261210130000_notes.sql", sql: "b" },
    ]);
  });

  it("refuses a next migration that leaves no room for the rows", () => {
    expect(() =>
      withRows([
        { name: "20261210120000_leads", sql: "a", rows: "rows of a" },
        { name: "20261210120001_notes", sql: "b", rows: null },
      ]),
    ).toThrow("Give 20261210120001_notes a later time.");
  });

  it("refuses a migration with no version", () => {
    expect(() => withRows([{ name: "leads", sql: "a", rows: null }])).toThrow(
      "Name a migration <yyyymmddhhmmss>_<what it does>.sql.",
    );
  });
});
