# Campaign Companion

Built on [Lovable](https://lovable.dev)'s TanStack Start starter: TanStack Start, React, Tailwind
CSS and a Supabase database, run with Bun.

## Working on it

You need Node 26, Bun and Docker.

```sh
bun install
node scripts/dev.ts     # the app against this checkout's own database, on a free port
node scripts/check.ts   # the one check: format, types, lint, tests, build, journeys, proof
```

`AGENTS.md` has the project's rules: where things go, how the schema changes, and how a change is
shown working.
