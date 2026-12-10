// The only connection to the database. Server functions (src/functions/) read and write through
// the client and the helpers here, which throw when a call failed, so no error is dropped, and
// read a list whole or by pages, never cut short where the data API stops without saying so.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

import type { Database } from "@/database.types";

import { serverEnv } from "./env";

export type Db = SupabaseClient<Database>;

/** A client acting as whoever holds `accessToken`, so row level security applies to them. */
export function dbAs(accessToken: string): Db {
  const env = serverEnv();
  return createClient<Database>(env.SUPABASE_URL, env.SUPABASE_PUBLISHABLE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

type Failure = { message: string } | null;
type Result = { data: unknown; error: Failure };

/**
 * An answer that isn't a list. The data API cuts a list at its row limit and says nothing, so a
 * list is read with everyRow() or pageOf(), and must() and maybe() don't take one.
 */
type OneThing<R extends Result> = [NonNullable<R["data"]>] extends [never]
  ? R
  : NonNullable<R["data"]> extends readonly unknown[]
    ? "A list is read with everyRow(), which asks for the list's count and reads until it has that many rows, or a page of it with pageOf()."
    : R;

/** The call's data, which must be there. Throws the database's own words when the call failed. */
export function must<R extends Result>(result: R & OneThing<R>): NonNullable<R["data"]>;
export function must({ data, error }: Result): unknown {
  if (error) throw new Error(error.message);
  if (data === null || data === undefined) throw new Error("The database answered with nothing.");
  return data;
}

/** The call's data, or null when there is none, as from a .maybeSingle() that found no row. */
export function maybe<R extends Result>(result: R & OneThing<R>): NonNullable<R["data"]> | null;
export function maybe({ data, error }: Result): unknown {
  if (error) throw new Error(error.message);
  return data ?? null;
}

/** A call that answers with nothing, such as a delete. */
export function ok({ error }: { error: Failure }): void {
  if (error) throw new Error(error.message);
}

/**
 * The most rows the data API gives in one answer: `max_rows` in supabase/config.jsonc, and
 * production's default. An answer stops there without saying so.
 */
export const MAX_ROWS = 1000;

/** How many times a list longer than one answer is read from its start before giving up. */
const READS = 3;

/** A list query, before it's sent. Ranged when asked for some of its rows. */
type Ranged<Row> = {
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: Row[] | null; error: Failure; count: number | null }>;
};

/**
 * Every row of a list. `list` makes the query, which asks for its count along with its rows
 * (`.select(columns, { count: "exact" })`) and has an order that can't tie, such as by id. The
 * list is whole when it holds that many rows, so one that fits in one answer, as nearly all do,
 * takes one request, and nothing can change between two reads of it. A longer one is asked again
 * from where each answer ended, and read from its start again if its count changed on the way.
 */
export async function everyRow<Row>(list: () => Ranged<Row>): Promise<Row[]> {
  for (let read = 1; read <= READS; read += 1) {
    const rows = await onceThrough(list);
    if (rows) return rows;
  }
  throw new Error("This list kept changing while it was read. Try again.");
}

/** One read of the list from its start, or null when it changed between two of its answers. */
async function onceThrough<Row>(list: () => Ranged<Row>): Promise<Row[] | null> {
  const rows: Row[] = [];
  let whole: number | null = null;
  for (;;) {
    const { data, error, count } = await list().range(rows.length, rows.length + MAX_ROWS - 1);
    if (error) throw new Error(error.message);
    if (count === null) {
      throw new Error(
        'A list read with everyRow() asks for its count: .select(columns, { count: "exact" }), or .rpc(name, args, { count: "exact" }).',
      );
    }
    whole ??= count;
    if (count !== whole) return null;
    rows.push(...(data ?? []));
    if (rows.length >= count) return rows;
    if (!data || data.length === 0) return null;
  }
}

/** Some rows of a list, and where the next page starts, or null when this is the last. */
export type Page<Row> = { rows: Row[]; next: number | null };

/**
 * The page of `size` rows starting at row `from`. `list` makes the query, in an order that can't
 * tie. It asks for one row more than the page holds, so the page always says whether there's
 * another and where it starts.
 */
export async function pageOf<Row>(
  list: () => Ranged<Row>,
  from: number,
  size: number,
): Promise<Page<Row>> {
  if (!Number.isInteger(size) || size < 1 || size >= MAX_ROWS) {
    throw new Error(`A page holds from 1 to ${MAX_ROWS - 1} rows, not ${size}.`);
  }
  const { data, error } = await list().range(from, from + size);
  if (error) throw new Error(error.message);
  const rows = data ?? [];
  if (rows.length > size) return { rows: rows.slice(0, size), next: from + size };
  return { rows, next: null };
}
