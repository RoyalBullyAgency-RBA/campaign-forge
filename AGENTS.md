# Campaign Forge

The Anchor Campaign Generator. Turns customer **Avatars** and **Products** into a library of
AI-generated marketing assets — ad copy, email sequences, social posts, landing-page sections,
image variations — through a durable job queue with schema-validated AI output.

React 18 + Vite + TypeScript, shadcn/ui on Tailwind 3, Supabase (Lovable Cloud) for data and
edge functions, Lovable AI Gateway for text, Leonardo AI for images.

The repo directory and the `origin` remote are both named `campaign-forge`. The Lovable project
is named **Campaign Ignition** (slug `campaign-master-craft`) — the names are historical, the
product is Campaign Forge.

## Decision transparency

When the user asks for a recommendation, prioritization, workflow route, or judgement call,
give an inspectable reasoning summary rather than only the conclusion. State the situation
you inferred, the evidence that matters, why the recommendation fits, the realistic
alternatives considered, and any uncertainty that could change it. Develop the answer enough
for the user to correct the shared understanding; routine facts and implementation updates
can stay brief.

Treat tentative language as exploration. Distinguish the user's explicit decisions from agent
inferences and proposals. When the user must act, explain why, what it accomplishes, and the
single next action; perform everything else the agent can safely do itself.

## This repo has two remotes, and they are not the same project

| Remote | Repository | Role |
|---|---|---|
| `origin` | `RoyalBullyAgency-RBA/campaign-forge` | The original repo. Not connected to Lovable. |
| `lovable` | `RoyalBullyAgency-RBA/campaign-master-craft` | Created by Lovable's git sync. Two-way synced with the **Campaign Ignition** project. |

Lovable has **no import**. The codebase reached Lovable by force-pushing the local branch
`lovable-sync` onto `lovable/main`, overwriting the scaffold Lovable generated. That scaffold
is preserved as the tag `lovable-scaffold` on the `lovable` remote.

Commits pushed to `lovable/main` flow into the Lovable editor; edits made in Lovable come back
as commits on that branch. `origin/main` does not participate. **Decide which remote is
canonical before pushing** — nothing reconciles them automatically.

## The stack mismatch is real and intentional

Lovable's current default template is **TanStack Start + React 19 + Tailwind 4 + Bun + Nitro**.
This app is the **previous** Lovable stack: a Vite SPA, React 18, react-router-dom, Tailwind 3.
`.lovable/project.json` still declares `template: tanstack_start_ts_current` because that is
what provisioned the sandbox; the code is not that template and must not be migrated toward it
casually.

It builds and serves correctly today because `vite.config.ts` matches the old Lovable
convention — `host: "::"`, `port: 8080`, `componentTagger()`. Preserve those three.

## Things that will bite you

- **`src/integrations/supabase/types.ts` is generated.** Never edit by hand.
- **`supabase/migrations/` is the source of truth** for schema, RLS, RPCs and triggers.
  The Lovable Cloud database attached to Campaign Ignition is **fresh and empty** — none of the
  ~90 migrations have been applied there. The app will boot, authenticate, then fail on the
  first query until they are.
- **Internal functions reject the anon key.** The queue worker, generators, ZIP builder and
  notification sender require `INTERNAL_FUNCTION_SECRET`; see
  `supabase/functions/_shared/internalAuth.ts`. Without it they refuse every request.
- **`.env` is gitignored and holds only publishable values.** Service-role keys, Leonardo,
  Meta and People Cloner secrets live in Lovable Cloud secrets, read via `Deno.env.get(...)`.
- **Two subsystems ship dormant.** The `meta-*` functions (Facebook/Instagram publishing) and
  the `people-cloner-*` functions (People Profiles import) are deliberately unconfigured.
  Unset secrets are the intended state, not a gap. People Cloner is first-party — it points at
  your own deployment, not a vendor — and its webhook receiver stays disabled until the sending
  side exists.
- **Email is not wired.** `send-notification` detects `RESEND_API_KEY` / `BREVO_API_KEY` /
  `MAILGUN_CONNECTION_KEY`, but the actual send was never implemented.
- **This machine has Windows PowerShell 5.1 only.** No `pwsh`, no `openssl`. PowerShell 7
  syntax (`&&`, `??`, ternaries) is a parse error. Bundled `.sh` skill helpers need Git Bash.

## Domain documentation

- `docs/TECHNICAL_CONTEXT.md` — the system of record for architecture, the queue, asset
  schemas, and each subsystem's phases.
- `docs/database_schema.sql` — schema reference.
- `docs/SOCIAL_SCHEDULER_RUNBOOK.md` — scheduling and publish operations.
- `docs/META_APP_CONFIGURATION.md` — every Meta dashboard setting, and the server secrets it
  maps to. Contains no secrets.
- `docs/PEOPLE_CLONER_WEBHOOK.md` — the webhook contract. Marked **not operational**.

## Agent skills

### Portable workflows

The canonical skills live in `.agents/skills/<name>/SKILL.md`. Before using a skill,
read `docs/agents/skill-runtime.md`, then its full `SKILL.md` and required references.
Resolve sibling skills here even if the app has not included them in its picker.
Read only the skills needed for the task.

Treat `/ask-matt`, `$ask-matt`, and "use ask-matt" as the same workflow request when
that text reaches the agent. Apply this mapping to every skill name. `ask-matt`
recommends a route; it does not automatically begin implementation.
Maintain shared instructions here, never in generated app compatibility files.

**`.claude/skills/` and `CLAUDE.md` are generated, and both are gitignored.**
`scripts/export-claude-skills.mjs` writes one stub per skill to
`.claude/skills/<name>/SKILL.md` that points back at the canonical folder;
`scripts/check-agent-skills.mjs` validates the set. A fresh clone therefore has **no slash
commands and no auto-loaded instructions at all** until the export has been run:

```
node scripts/export-claude-skills.mjs
```

Run it again after checking out any branch that predates `.agents/skills` — `lovable-sync`
as it stands today, and any branch cut before `c44ff3b`. Those branches do not track the
canonical tree, so checking one out takes it away while leaving stale generated files
behind. Nothing reports this; edits to `.agents/skills` simply stop reaching the agent.

### Issue tracker

GitHub Issues on `RoyalBullyAgency-RBA/campaign-master-craft` — the `lovable`
remote, not `origin`. See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles, each label string equal to its name.
See `docs/agents/triage-labels.md`.

### Domain docs

Single-context — one `CONTEXT.md` and `docs/adr/` at the repo root, both created
lazily by `/domain-modeling`. See `docs/agents/domain.md`.

### Testing

Vitest + Testing Library for units, beside the code they test or under `src/test/`.
Playwright for end-to-end (`playwright.config.ts`). Deno tests cover the edge-function
shared modules — `deno test --allow-env --no-check`.
