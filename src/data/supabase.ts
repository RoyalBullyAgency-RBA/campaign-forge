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
    ? "A list is read with everyRow(), which keeps asking until it has every row."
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

/** How many rows one request asks for. Any number works: the reading stops at an empty answer. */
const ASK = 1000;

/** A list query, before it's sent. Every list the database client builds is one. */
type Listed<Row> = {
  range(from: number, to: number): PromiseLike<{ data: Row[] | null; error: Result["error"] }>;
};

/**
 * Every row of a list. The data API stops an answer at its own row limit without saying so, so
 * this asks again from where each answer ended, until one comes back empty. Give the list an
 * order that can't tie, so no row is skipped between two requests.
 */
export async function everyRow<Row>(list: () => Listed<Row>): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await list().range(rows.length, rows.length + ASK - 1);
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return rows;
    rows.push(...data);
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
