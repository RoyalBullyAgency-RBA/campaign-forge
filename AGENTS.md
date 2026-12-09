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

- **One check.** `bun run check` runs formatting, types, lint, unit and database tests, the build,
  the browser journeys and the proof rules. It needs Docker and the local database:
  `bun run db:start` once per boot. CI runs the same check on every push.
- **The schema is ours, not Lovable's.** The owner chose this over the Lovable rule above. Change it
  with a new file in `supabase/migrations/`, never by editing one already applied. Then
  `bun run db:reset` locally and `bun run db:types`. Production gets the same SQL through the Lovable
  MCP's `query_database`, recorded in `supabase_migrations.schema_migrations`.
- **Doors.** Each outside contact (database, server functions, secrets, network, clock) has one
  module it must go through. `eslint-rules/doors.js` lists them, and lint names the door to use.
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
