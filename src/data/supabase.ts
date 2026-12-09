// The only connection to the database. Everything else reads and writes through src/data/.
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";

import type { Database } from "./database.types";

export type Db = SupabaseClient<Database>;

// Public by design: Vite builds VITE_* values into the browser bundle, and row level security
// is the access control. Production values live in .env; the check and scripts/dev.ts pass a local database's instead.
const env = z
  .object({
    VITE_SUPABASE_URL: z.url(),
    VITE_SUPABASE_PUBLISHABLE_KEY: z.string().min(20),
  })
  .parse({
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  });

export const supabaseUrl = env.VITE_SUPABASE_URL;
export const supabaseKey = env.VITE_SUPABASE_PUBLISHABLE_KEY;

let browserClient: Db | null = null;

/** The signed-in browser's client. Its session lives in localStorage. */
export function db(): Db {
  browserClient ??= createClient<Database>(supabaseUrl, supabaseKey, {
    auth: { persistSession: true, autoRefreshToken: true },
  });
  return browserClient;
}

/** A client acting as whoever holds `accessToken`, for server functions. */
export function dbAs(accessToken: string): Db {
  return createClient<Database>(supabaseUrl, supabaseKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: `Bearer ${accessToken}` } },
  });
}

export const FILES_BUCKET = "client-files";

type Result = { data: unknown; error: { message: string } | null };

/**
 * An answer that isn't a list. The data API cuts a list at its row limit and says nothing, so a
 * list is read with everyRow, and must() and maybe() don't take one.
 */
type OneThing<R extends Result> =
  NonNullable<R["data"]> extends readonly unknown[]
    ? "A list is read with everyRow(), which asks for the list's count and reads until it has that many rows."
    : R;

// These throw the database's own message when a call fails, so no error is dropped on the way.

/** The call's data, which must be there. */
export function must<R extends Result>(result: R & OneThing<R>): NonNullable<R["data"]>;
export function must({ data, error }: Result): unknown {
  if (error) throw new Error(error.message);
  if (data === null || data === undefined) throw new Error("The database returned nothing");
  return data;
}

/** The call's data, or null when there is none (a maybeSingle that found no row). */
export function maybe<R extends Result>(result: R & OneThing<R>): NonNullable<R["data"]> | null;
export function maybe({ data, error }: Result): unknown {
  if (error) throw new Error(error.message);
  return data ?? null;
}

/** How many rows one request asks for. Any number works: the count says when the list is whole. */
const ASK = 1000;

/** How many times a list longer than one answer is read from its start before giving up. */
const READS = 3;

/** A list query that asks for its count, before it's sent. */
type Listed<Row> = {
  range(
    from: number,
    to: number,
  ): PromiseLike<{ data: Row[] | null; error: Result["error"]; count: number | null }>;
};

/**
 * Every row of a list. The data API stops an answer at its own row limit without saying so, so
 * the list is asked for its count as well (`{ count: "exact" }`), and it's whole when it holds
 * that many rows. A list that fits in one answer, as nearly all do, takes one request, so nothing
 * can change between two reads of it. A longer one is asked again from where each answer ended,
 * in an order that can't tie, and read again from its start if its count changed on the way.
 */
export async function everyRow<Row>(list: () => Listed<Row>): Promise<Row[]> {
  for (let read = 1; read <= READS; read += 1) {
    const rows = await onceThrough(list);
    if (rows) return rows;
  }
  throw new Error("This list kept changing while it was read. Try again.");
}

/** One read of the list from its start, or null when it changed between two of its answers. */
async function onceThrough<Row>(list: () => Listed<Row>): Promise<Row[] | null> {
  const rows: Row[] = [];
  let whole: number | null = null;
  for (;;) {
    const { data, error, count } = await list().range(rows.length, rows.length + ASK - 1);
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

/**
 * A storage call's data. Storage answers with exactly the files it was asked about, so its lists
 * aren't cut short the way the data API's are.
 */
export function fromStorage<R extends Result>({ data, error }: R): NonNullable<R["data"]> {
  if (error) throw new Error(error.message);
  if (data === null || data === undefined) throw new Error("Storage returned nothing");
  return data;
}

/** A call that returns nothing. */
export function ok({ error }: Result): void {
  if (error) throw new Error(error.message);
}
