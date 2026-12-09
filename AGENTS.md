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

# Campaign Forge's own rules

- **One check.** `node scripts/check.ts` installs, then runs formatting, types, lint, the database's
  own tests, the unit and database tests, the build, the browser journeys and the proof rules. It
  stops at the first step that fails and names it. It needs Docker running and nothing else: each
  run starts its own database, app and fake ElevenLabs on free ports and deletes them when it ends,
  so two checkouts can run it at once. CI runs the same command on every push.
- **One test file.** `node scripts/test.ts <test file> <junit report>` runs one unit, database or
  journey file the same way. `node scripts/dev.ts` runs the app to click through, against its own
  database. `bun run dev` is Lovable's and reads the real one: don't try things out there.
- **Rules.** Lint holds what a test and the app may not do, such as a sleep, a raised time limit, a
  dropped error or a server function that takes data unparsed (`eslint-rules/banned.js`). Each
  message names the fix. No comment switches a check off. If a rule fails correct code, say so and
  stop: the exception goes in `eslint.config.js`, which a ticket doesn't change.
- **The schema is ours, not Lovable's.** The owner chose this over the Lovable rule above. Change it
  with a new file in `supabase/migrations/`, never by editing one already applied. A migration that
  makes a table gets rows for it in `supabase/rows/<migration>.sql`, written for the tables as that
  migration leaves them: the check applies every later migration over those rows, the way
  production's rows will meet it. A table has row level security on, or the check fails. Then
  `node scripts/types.ts`. Production gets the same SQL through the Lovable MCP's `query_database`,
  recorded in `supabase_migrations.schema_migrations`.
- **Saves.** Each thing a person opens, changes and saves has a version: a client's name, each of
  its two cards, each person and each reference object. A save says which version its editor read
  (`Opened` in `src/domain/clients.ts`), and the database refuses it when someone else saved first,
  so nobody's change is undone without a word. A row's own fields are saved with
  `.update({ …, version: read + 1 }).eq("version", read)`; a save that replaces several rows goes
  through a database function that takes the version (`supabase/migrations/20261209130000_versions.sql`).
  A new thing people edit gets a `version` column and a test in `tests/db/` that the second save
  of one version is refused.
- **Lists.** The data API cuts a list at its row limit and doesn't say so. Read a list with
  `everyRow()`, asking the query for its count (`.select(columns, { count: "exact" })`), one row
  with `must()` or `maybe()`, and a call with no answer with `ok()`, all from
  `src/data/supabase.ts`. No `.limit()` or `.range()` anywhere else.
- **Controls.** A button is a `Button` or an `ActionButton` and a form is an `ActionForm`
  (`src/components/ui/action.tsx`). They stay off until the page is ready and while their own work
  runs. Give `onClick` the write's promise, as in `onClick={() => save.mutate([…])}`, so the button
  knows when the work ends.
- **Doors.** Each outside contact (database, server functions, secrets, network, clock, writing a
  time) has one module it must go through. `eslint-rules/doors.js` lists them, and lint names the door to use.
- **Proof.** Every change someone could see gets a journey in `tests/e2e/`: a browser test that
  walks it and calls `shot("name")` at each step a person would look at. The check's last step
  (`tests/proof/`) fails a journey that passes without a screenshot, a journey that's skipped, and
  a screen (a route file with a `component`) that no journey took a screenshot on. CI uploads the
  screenshots, a video of each journey and `proof.json`, which lists them, as the `proof` artifact.
  See `.claude/skills/verify-campaign-forge/SKILL.md`.
- **ElevenLabs.** The key lives in Lovable's Secrets as `ELEVENLABS_API_KEY` and is read only in
  `src/server/env.ts`. Tests and proof runs use the fake in `tests/fakes/elevenlabs.ts`; never spend
  real credits from a test.
- **Legacy.** The old app's tables sit in the `legacy` schema in production. Build nothing on them.
  `supabase/ops/restore-legacy.sql` puts them back.
