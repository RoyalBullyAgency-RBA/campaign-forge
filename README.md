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

`bun install` links node_modules into one package store shared by every checkout on the PC, under
bun's cache (`bunfig.toml`). Clearing that cache (`bun pm cache rm`) or deleting a package from it
breaks every checkout at once, loudly ("Cannot find module"), and the next `bun install`, which
the check runs first, puts it back. A file deleted inside a stored package isn't noticed by
`bun install` and may not fail loudly: `bun install --force` rebuilds the store's packages.

`AGENTS.md` has the project's rules: where things go, how the schema changes, and how a change is
shown working.
