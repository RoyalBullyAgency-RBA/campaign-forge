<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

# Campaign Companion's own rules

These are the project's own. Where one differs from the block above, the owner chose it.

- **One check.** `node scripts/check.ts` installs, then runs formatting, types, lint, the database
  and its own tests, the unit and database tests, the build, the journeys and the proof rules. It
  stops at the first step that fails and names it. It needs Docker running and nothing else: each
  run starts its own database and app on free ports and deletes them when it ends, so two checkouts
  can run it at once, even if the branch changes while it runs. GitHub runs the same command on
  every push and pull request. After a change to `scripts/stack.ts`, `node scripts/stack-proof.ts`
  proves no database is left behind by a branch switch, a killed run or a deleted worktree, and
  that no start deletes another checkout's live database.
- **One test file.** `node scripts/test.ts <test file> <junit report>` runs one unit, database or
  journey file the same way. `node scripts/dev.ts` runs the app to click through, against its own
  fresh database. `bun run dev` is Lovable's and reads whatever `.env` points at: don't try things
  out there.
- **Rules.** Lint holds what the app and the tests may not do (`eslint-rules/banned.js`), and each
  message names the fix. No comment switches a check off. If a rule fails correct code, say so and
  stop: its exception goes in `eslint.config.js`, which a ticket doesn't change.
- **Doors.** Each outside contact has one module it goes through, and lint names it
  (`eslint-rules/doors.js`): the database is `src/server/db.ts`, the server's settings and secrets
  `src/server/env.ts`, an outside service `src/server/services/<service>.ts`, the clock
  `src/lib/clock.ts`, and writing a time `src/lib/time.ts`.
- **Where things go.** Pages are route files in `src/routes/`. Server functions
  (`createServerFn`, with `.validator(<zod schema>)` before `.handler` when they take data) go in
  `src/functions/`; code only the server runs, in `src/server/`. Controls are a `Button`,
  `ActionButton` or `ActionForm` (`src/ui/action.tsx`), which stay off until the page is ready
  and while their work runs: return the work's promise from `onClick`. After a change, read
  queries again with `refreshed()` (`src/lib/refreshed.ts`). A failure the person should see is a
  `Result` (`src/lib/result.ts`) or `showError()`; anything else throws.
- **The schema is ours, not Lovable's.** The owner chose this over the Lovable rule in the block
  above. Change it with a new file in `supabase/migrations/`, named
  `<yyyymmddhhmmss>_<what it does>.sql`, never by editing one already applied. A migration that
  makes a table also makes `supabase/rows/<migration>.sql`, rows written for the tables as that
  migration leaves them: the check applies every later migration over them, as production's rows
  will meet it. Every table has row level security on and a policy for each way the app uses it,
  each with a test in `tests/db/` that acts as its own user (`newUser()` in
  `tests/support/database.ts`). Then `node scripts/types.ts` writes `src/database.types.ts`.
  Production gets the same SQL through the Lovable MCP's `query_database`, recorded in
  `supabase_migrations.schema_migrations`.
- **Data.** Read and write through `src/server/db.ts`: one row with `must()` or `maybe()`, a call
  with no answer with `ok()`, a list with `everyRow()` (asking for its count:
  `.select(columns, { count: "exact" })`) or `pageOf()`. No `.limit()` or `.range()` elsewhere. A
  thing a person opens, changes and saves has a `version`; a save sends
  `.update({ ...changed, version: read + 1 }).eq("version", read)`, and no row back means someone
  else saved first. A write that reads nothing first is a database function, called with `.rpc()`.
- **Time.** Code that needs the time takes it as an argument; only an entry point calls `now()`.
  Write a time with `formatMoment()` or `formatDay()` in the time zone you're given.
- **Tests own their world.** Each test makes its own user, rows and fake state, and reads nothing
  it didn't make; tests run shuffled, one at a time. Each journey starts from the database and
  the mailbox as the run started them (`tests/e2e/fixtures.ts`), so it names what it makes plainly
  ("Harbor Lane Bakery", `newTeammate("Stefan", …)`) and makes nothing random: the same commit
  takes the same screenshots on every run. No sleeps, no raised time limits, no retries.
  A journey waits for what it expects with `expect(locator)` and never reads the page once.
- **Outside services.** A ticket that first talks to a service adds its door in
  `src/server/services/`, its address and secret to `src/server/env.ts`, and a fake in
  `tests/fakes/` that changes only when called, added to the list in `tests/fakes/index.ts`. The
  fake is a `Fake` (`tests/support/fakes.ts`): a name, a server, and the app's settings that send
  it there. That list is all the wiring: the check, `scripts/test.ts` and `scripts/dev.ts` give
  each fake a port, serve it, and start the app with its settings, so no ticket changes them. A
  journey changes a fake's state by calling the fake's own functions. Nothing spends real money
  or reaches real people from a test.
- **Proof.** Every change someone could see gets a journey in `tests/e2e/`: a browser test that
  walks it and calls `shot("name")` at each step a person would look at, after waiting for what
  that step shows. Each shot, and the page each journey ends on, is checked for WCAG 2.2 A and AA.
  The check's last step (`tests/proof/`) fails a journey that passes without a screenshot, a
  journey that didn't pass, and a screen (a route file with a `component`) that no journey took a
  screenshot on. CI uploads the screenshots, a video of each journey and `proof.json` as the
  `proof` artifact. Take no screenshot by hand.
- **Planted.** A file whose name holds `planted` is setup's, and no ticket writes one: setup's
  proof of the check (`tests/proof/breaks.json`) plants each of its mistakes in such a file or in
  another file setup owns, so that no change to the app can stop a mistake fitting.
- **Name.** The app is called Campaign Companion wherever a name is shown.
