# Campaign Forge

The Anchor Campaign Generator. Turns customer **Avatars** and **Products** into a library of
AI-generated marketing assets — ad copy, email sequences, social posts, landing-page sections,
image variations — through a durable job queue with schema-validated AI output.

React 18 + Vite + TypeScript, shadcn/ui on Tailwind 3, Supabase (Lovable Cloud) for data and
edge functions, Lovable AI Gateway for text, Leonardo AI for images.

The repo directory and the `origin` remote are both named `campaign-forge`. The Lovable project
is still displayed as **Campaign Ignition**; the GitHub repo was renamed from
`campaign-master-craft` to `campaign-forge` on 2026-09-16, and Lovable followed the rename
automatically. The product is Campaign Forge.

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

## This repo is two-way synced with Lovable

One remote, `origin`, pointing at `RoyalBullyAgency-RBA/campaign-forge` — created by
Lovable's git sync and two-way synced with the **Campaign Ignition** project
(`67a82b0f-2cf5-47e1-9c56-091a4d144d05`). Trunk is `main`.

Commits pushed to `origin/main` flow into the Lovable editor; edits made in Lovable come back
as commits on that branch. **Pull before starting local work and push before prompting
Lovable**, or the two diverge — that is exactly how 22 agent-authored migrations and three
local commits ended up on separate lineages on 2026-09-14.

Lovable has **no import**. The codebase reached Lovable by force-pushing over the scaffold it
generated; that scaffold is preserved as the tag `lovable-scaffold` (`f270823`).

A second repo, `RoyalBullyAgency-RBA/campaign-forge`, held the original import. Its only
commit is an ancestor of `main`, so it carried nothing unique; it is being retired, and a
mirror sits at `C:UsersAnonCodeWork_backupscampaign-forge-origin.git`.

**Never disconnect the project from GitHub in Lovable to "reconnect" it.** Lovable's
documentation is explicit that reconnecting **creates a new repository** and leaves this one
orphaned. Renaming the repo on GitHub is safe — Lovable follows the rename. Transferring it to
another account or organisation is not: that breaks the sync.

## The stack mismatch is real and intentional

Lovable's current default template is **TanStack Start + React 19 + Tailwind 4 + Bun + Nitro**.
This app is the **previous** Lovable stack: a Vite SPA, React 18, react-router-dom, Tailwind 3.
`.lovable/project.json` still declares `template: tanstack_start_ts_current` because that is
what provisioned the sandbox; the code is not that template and must not be migrated toward it
casually.

It builds and serves correctly today because `vite.config.ts` matches the old Lovable
convention — `host: "::"`, `port: 8080`, `componentTagger()`. Preserve those three.

## Things that will bite you

- **Edge functions pushed through git sync are not deployed. Ask Lovable's agent instead.**
  Lovable deploys functions *its own agent authors* — source arriving over git sync lands in
  the repo and stops there, silently. All 41 functions sat undeployed from the force-push
  until 2026-09-16, returning 404 while Lovable's sandbox served their source in full.
  ValHolla is the control: 71 functions, no deploy script, no CI, all live, because Lovable
  wrote them there. **The fix is a chat message to Lovable's agent asking it to deploy the
  existing functions unmodified** — that worked, cost ~2.4 credits, and changed no code. The
  MCP cannot do it directly: `deploy_project` publishes the frontend only. Expect to repeat
  this for every function added locally and pushed.
- **A 404 from a function is not proof it is missing — read the body.** The gateway answers
  `{"code":"NOT_FOUND","message":"Requested function was not found"}` for a function that is
  not deployed. A *deployed* function can return its own 404 with a different body:
  `meta-deletion-status` answers `{"error":"Not found"}` for any request without a valid
  `?code=`. Probing by status code alone reports it as missing when it is live.
- **`src/integrations/supabase/types.ts` is generated.** Never edit by hand.
- **The live database is the source of truth, not `supabase/migrations/`.** The schema is
  applied — 51 tables, 83 routines, 165 RLS policies, 10 storage buckets — but the folder's 95
  files cannot reproduce it, because 23 were skipped and 22 agent-authored replacements took
  their place. `supabase db reset` is expected to fail. Read
  `docs/adr/0001-lovable-cloud-database-is-the-source-of-truth.md` before touching this folder.
- **There is no staging database.** One Lovable Cloud database serves everything; local work
  and the Lovable preview hit the same data. It holds no real data today, which is the only
  reason that is safe. Revisit before the first real customer record lands.
- **The Vault is a second secret store, and it is empty.** `INTERNAL_FUNCTION_SECRET` in
  Lovable Cloud secrets covers edge functions via `Deno.env.get()`. It does **not** cover the
  pg_cron dispatchers: `trigger_social_publish_dispatch()` and
  `trigger_people_profile_reconcile()` read `internal_function_secret`,
  `social_publish_worker_url` and `people_cloner_reconcile_url` from
  `vault.decrypted_secrets`, and silently `RAISE NOTICE` and return when they are missing.
  As of 2026-09-16 the vault holds nothing, so cron has fired 1,248 times with zero HTTP
  requests issued. `docs/SOCIAL_SCHEDULER_RUNBOOK.md` has the `vault.create_secret` calls.
  Rotating the secret means changing it in **both** places.
- **Internal functions reject the anon key — but they do *not* require
  `INTERNAL_FUNCTION_SECRET`.** `supabase/functions/_shared/internalAuth.ts` accepts *either*
  `SUPABASE_SERVICE_ROLE_KEY` *or* `INTERNAL_FUNCTION_SECRET`, and explicitly denylists
  publishable/anon tokens. Supabase injects the service-role key into every edge function
  automatically, and `getInternalCallToken()` returns exactly that — so the whole internal
  call chain (automation-worker → generators → ZIP → notifications) authenticates with the
  service key and works with `INTERNAL_FUNCTION_SECRET` unset. That secret matters only for
  *external* callers, notably the pg_cron dispatchers, which read it from the Vault. An
  earlier version of this entry said internal functions "refuse every request" without it;
  that was wrong and would send you hunting a secret you do not need.
- **`.env` is TRACKED, and holds only publishable values.** It was gitignored until
  2026-09-16, which is why the published site rendered blank: Vite inlined
  `VITE_SUPABASE_URL` as `undefined` and `createClient` threw before React mounted. Lovable's
  agent maintains this file, and `VITE_*` values are compiled into the browser bundle anyway,
  so they carry no secrecy — RLS is the control. Service-role keys, Leonardo, Meta and People
  Cloner secrets live in Lovable Cloud secrets, read via `Deno.env.get(...)`, never here.
- **Two secret stores, and they are not interchangeable.** Lovable Cloud secrets feed
  `Deno.env.get()` inside *edge functions*. The Supabase **Vault** feeds `vault.decrypted_secrets`,
  which is what the *Postgres* pg_cron dispatchers read. Postgres cannot see an edge function's
  environment, so setting a value in one store does nothing for the other.
- **Two subsystems ship dormant.** The `meta-*` functions (Facebook/Instagram publishing) and
  the `people-cloner-*` functions (People Profiles import) are deliberately unconfigured.
  Unset secrets are the intended state, not a gap. People Cloner is first-party — it points at
  your own deployment, not a vendor — and its webhook receiver stays disabled until the sending
  side exists.
- **Email is not wired.** `send-notification` detects `RESEND_API_KEY` / `BREVO_API_KEY` /
  `MAILGUN_CONNECTION_KEY`, but the actual send was never implemented.
- **Install with pnpm; `package-lock.json` and `bun.lock` are Lovable's.** `pnpm-lock.yaml`
  is ours, and Lovable never reads it — its cloud build resolves from its own — so the
  compatibility contract with Lovable is `package.json` alone. When Lovable's bot commits a
  dependency change, re-run `pnpm install` to catch `pnpm-lock.yaml` up, or it drifts silently.
- **This machine has Windows PowerShell 5.1 only.** No `pwsh`, no `openssl`. PowerShell 7
  syntax (`&&`, `??`, ternaries) is a parse error. Bundled `.sh` skill helpers need Git Bash.

## Domain documentation

- **`DOMAIN.md`** — the model: entities, what owns what, and the open questions about
  where the schema and the business may not line up. Each carries a status line, and anything
  the user has not explicitly confirmed says so — an idea raised while thinking out loud is
  not a requirement. Read it before changing anything about ownership or scoping.
- **`CONTEXT.md`** — the glossary, with the synonyms to avoid.
- `docs/TECHNICAL_CONTEXT.md` — architecture, the queue, asset schemas, and each
  subsystem's phases. **Describes Anchor's deployment, not this one** — accurate about
  a different running system, unverified here. Hints, not a system of record.
- `docs/database_schema.sql` — schema reference.
- `docs/SOCIAL_SCHEDULER_RUNBOOK.md` — scheduling and publish operations.
- `docs/META_APP_CONFIGURATION.md` — every Meta dashboard setting, and the server secrets it
  maps to. Contains no secrets.
- `docs/PEOPLE_CLONER_WEBHOOK.md` — the webhook contract. Marked **not operational**.
- `docs/adr/` — decisions that are hard to reverse and surprising without context. Read any
  that touch the area you are about to work in.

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

Run it again after checking out any branch cut before `e59dfb2`. Those branches do not track
the canonical tree, so checking one out takes it away while leaving stale generated files
behind. Nothing reports this; edits to `.agents/skills` simply stop reaching the agent.

### Issue tracker

GitHub Issues on `RoyalBullyAgency-RBA/campaign-forge` — the `origin` remote.
See `docs/agents/issue-tracker.md`.

### Triage labels

The five canonical roles, each label string equal to its name.
See `docs/agents/triage-labels.md`.

### Domain docs

Single-context, with `DOMAIN.md` (the model) and `CONTEXT.md` (the glossary) kept separate,
plus `docs/adr/` at the repo root. All three exist as of 2026-09-16.
See `docs/agents/domain.md`.

### Testing

Vitest + Testing Library for units, beside the code they test or under `src/test/`.
Playwright for end-to-end (`playwright.config.ts`). Deno tests cover the edge-function
shared modules — `deno test --allow-env --no-check`.
