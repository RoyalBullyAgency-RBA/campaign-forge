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
bun's cache (`bunfig.toml`). Deleting a package from the store breaks every checkout that uses it,
loudly ("Cannot find module"), and the next `bun install`, which the check runs first, builds
only the missing package again. A file deleted inside a stored package isn't noticed by
`bun install` and may not fail loudly: delete that package's whole store folder (the real path of
`node_modules/.bun/<package>`), then run `bun install`.

`bun install --force` and `bun pm cache rm` replace or remove the whole store, which every other
checkout is reading, and on Windows bun moves each package out before the new one is in. Run them
only when no other checkout is installing, building or testing. After `bun pm cache rm`, each
checkout needs `bun install` again. The store never shrinks: `bun pm cache prune` leaves it alone
(about 300 MB now).

`AGENTS.md` has the project's rules: where things go, how the schema changes, and how a change is
shown working.
