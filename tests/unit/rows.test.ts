// A table a migration makes needs rows from that moment, for later migrations to run over.
import { describe, expect, it } from "vitest";

import { rowsMissing, tablesMade, withRows } from "../../scripts/rows.ts";

const leads = `
  -- create table public.notes (id uuid);
  create table public.leads (id uuid primary key, name text not null);
  alter table public.leads enable row level security;
  create table if not exists calls (id uuid primary key);
`;

describe("rows for migrations to run over", () => {
  it("finds the tables a migration makes, and not one in a comment", () => {
    expect(tablesMade(leads)).toEqual(["leads", "calls"]);
  });

  it("names each table made without rows, and the file to add them to", () => {
    const missing = rowsMissing([
      {
        name: "20260101000000_leads",
        sql: leads,
        rows: "insert into public.leads (id) values (gen_random_uuid());",
      },
    ]);
    expect(missing).toHaveLength(1);
    expect(missing[0]).toContain("makes the table calls with no rows");
    expect(missing[0]).toContain("supabase/rows/20260101000000_leads.sql");
  });

  it("wants a rows file at all, and isn't satisfied by an insert in a comment", () => {
    expect(rowsMissing([{ name: "a", sql: leads, rows: null }])).toHaveLength(2);
    expect(
      rowsMissing([
        {
          name: "a",
          sql: leads,
          rows: "-- insert into public.leads\ninsert into calls (id) values (gen_random_uuid());",
        },
      ]),
    ).toHaveLength(1);
  });

  it("asks nothing of a migration that makes no table", () => {
    expect(
      rowsMissing([
        { name: "b", sql: "alter table public.leads add column city text;", rows: null },
      ]),
    ).toEqual([]);
  });

  it("puts each migration's rows in right after it, before the next migration", () => {
    const files = withRows([
      { name: "20260102000000_calls", sql: "b", rows: null },
      { name: "20260101000000_leads", sql: "a", rows: "rows of a" },
    ]);
    expect(files.map((f) => f.file)).toEqual([
      "20260101000000_leads.sql",
      "20260101000001_rows_after_20260101000000_leads.sql",
      "20260102000000_calls.sql",
    ]);
    expect(files[1]?.sql).toBe("rows of a");
  });

  it("refuses a migration that leaves no second for the rows before it", () => {
    expect(() =>
      withRows([
        { name: "20260101000000_leads", sql: "a", rows: "rows of a" },
        { name: "20260101000001_calls", sql: "b", rows: null },
      ]),
    ).toThrow("leaves no room");
  });
});
