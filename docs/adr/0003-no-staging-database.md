# One database, no staging — local development reads and writes live data

There is a single Lovable Cloud Postgres behind Campaign Ignition. Local development, the
Lovable preview, and anything we ship all point at it. There is no staging project, no local
Supabase, and no seeded test database.

We chose this deliberately rather than drifting into it. The database currently holds **zero
auth users and no customer data**, so the blast radius of a mistake is a schema we can
reapply. Standing up and maintaining a second environment costs real work, and would also
mean keeping two schemas in step at a time when the migration folder cannot rebuild either of
them (see ADR-0001). The sibling ValHolla repo runs the same way — *"there is no local
database; local dev reads and writes production data"* — so this is house style, not a
shortcut taken once.

The alternative, a second Supabase project seeded from a dump, stays available and gets
cheaper to justify the moment the data is worth protecting.

**The trigger to revisit this is explicit: the first real customer record.** From that point
"test on production" stops being a reasonable trade and becomes an incident waiting to
happen. Whoever notices that threshold crossing should reopen this decision and write the ADR
that supersedes it, rather than treating the absence of staging as settled forever.

Until then, RLS is the only thing standing between a careless query and live rows, and every
credential in `.env` points at the same place the preview does.
