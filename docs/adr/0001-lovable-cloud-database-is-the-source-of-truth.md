# The Lovable Cloud database is the source of truth, not `supabase/migrations/`

On 2026-09-14 the Lovable agent applied this repo's migrations to the (until then empty)
Lovable Cloud database attached to **Campaign Ignition**. It did not apply them as written.
Of the 73 imported files it ran **50** verbatim, skipped **23**, and authored **22**
replacements of its own, which it committed to `main`. The resulting schema is correct —
the live table set matches the 51 `CREATE TABLE` in the imported migrations exactly, with no
drift in either direction — but `supabase/migrations/` now holds **95 files that cannot
reproduce it**. Replayed in timestamp order, the 23 skipped files would execute ahead of the
replacements that supersede them.

We accepted this rather than repairing the folder. There is one database, it holds no data,
there is no local Postgres and no CI that resets one, so nothing reads those files as a
recipe today. Pruning the 23 orphans or squashing all 95 into a baseline is real work that
buys nothing until a second environment exists.

**The consequence to know:** `supabase db reset` against this folder is expected to fail, and
that is not a bug to fix. If you ever need a second database, build it from the live schema —
`pg_dump` the Lovable project — not from this folder. `docs/database_schema.sql` is not a
substitute either: it was generated 2026-07-27, has 44 tables against the live 51, and says
of itself that it is an informational reference rather than a `pg_dump`.

Superseding this means creating a baseline migration and archiving the rest. Do that when a
second environment becomes real, and write the ADR that replaces this one.
