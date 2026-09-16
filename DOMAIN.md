# Campaign Forge — Domain Model

The model: what the entities are, what owns what, and **where today's schema diverges from
the model the business actually needs**. The glossary lives in `CONTEXT.md`; decisions live
in `docs/adr/`. This file is the place for gaps that are known and not yet closed.

Verified against the live database on 2026-09-16. `docs/adr/0001` explains why the live
database, not `supabase/migrations/`, is the reference.

## Entities

- **Avatar** — an ideal customer profile. The audience half of a generation request.
- **Product** — a thing being marketed. The offer half of a generation request.
- **Brand Kit** — logo, colours, fonts, voice and tone, banned words, tagline. The
  constraints that make output look like it came from one brand.
- **Campaign** — one generation run: an Avatar plus a Product, producing many Assets.
- **Campaign Asset** — one generated artefact (ad copy, email, social post, image).
- **Automation Job** — one unit of queued work. The durable spine of generation.
- **Team** — a set of people who collaborate and pool their work. See the divergence below:
  a Team is **not** a client.

## Divergence 1 — there is no Client, and the business needs one

**The model the business needs.** Royal Bully is an agency with a portfolio of home-services
contractors — roofing, construction, plumbing, HVAC, solar. Each is a separate brand with its
own Avatars, Products, Brand Kit and Campaigns, and they must never mix. An operator works on
one client at a time and switches between them.

**What the schema does.** There is no `clients` table among the 51 in the live database.
Ownership is per-user:

| Table | Scoped by |
| --- | --- |
| `avatars`, `products`, `campaigns`, `standalone_assets` | `user_id` |
| `brand_kits` | `owner_id` (a user) |
| `people_profiles` | `team_id` — the only team-scoped table |

**Team cannot stand in for Client.** Two independent reasons, both verified:

1. **One user owns at most one team.** `src/hooks/useTeam.ts:55-56` queries
   `.eq("owner_id", userId).maybeSingle()`. A second owned team makes that throw. Three
   clients cannot be three teams.
2. **Team membership pools work rather than partitioning it.**
   `src/pages/user/AvatarsPage.tsx:124` fetches `.in("user_id", allIds)` — the union of every
   member's Avatars. That is collaboration semantics: colleagues sharing one pile. A client
   boundary needs the opposite.

There *is* a `TeamSwitcher` (`src/components/team/TeamSwitcher.tsx`) backed by
`profiles.active_team_id`, so the "switch working context" control exists in the UI. Only its
backing concept is wrong.

**Why the gap exists.** Campaign Forge is a replication of Anchor Software's Campaign
Generator (see `CONTEXT.md`). Anchor markets its own product — one company, one brand — and
for that shape, `user_id` scoping is correct and a Client concept would be dead weight. The
app is not broken; it was built for a shape of business Royal Bully does not have.

**Anchor's schema will never be available for comparison.** Anchor lost access to their own
Lovable project — a forgotten password — which is why this recreation was commissioned in the
first place. Their deployed infrastructure keeps serving (7 of 8 edge functions probed on
`jkopmlyqlemobalimyjm` still answer), but nobody can get into the project to read or change
it. There is no reference implementation to copy and there will not be one. The Client design
is ours to make from scratch.

**Status: open, undecided.** Closing it means a real `Client` entity owning Avatars, Products,
Brand Kits and Campaigns. Timing matters: every table above holds **zero rows** as of
2026-09-16, so the migration is free today and stops being free the moment internal use
begins. Record the decision as an ADR when it is taken.

## Divergence 2 — the queue works, but nothing restarts it

**Resolved in part on 2026-09-16: the pipeline ran end to end for the first time.** Campaign
"The 'Unplug to Reconnect' Initiative" was enqueued at 00:32:55 UTC and the full chain fired —
`generation_enqueued` → `pick_next_job` → generate → schema-validate → persist → partial
re-queue → self-kick → email_notification succeeded. `campaign_brief` generated successfully.
The queue, its locking, its partial-completion re-queue and its self-kick all work here.

**What does not work: recovery from a failed attempt.** `ad_copy` failed ("AI returned invalid
JSON"), the job went to `queued` with `attempts = 2` and a `run_after` two minutes in the past,
unlocked, and nothing picked it up. Ten assets remain `queued` and the campaign sits in
`generating` indefinitely.

The worker self-kicks only *while it is running*. Once it returns with a job in retry-wait,
the only wake-up paths are `kick-worker` called from the frontend on enqueue/resume, or a
cron — and `cron.job` holds no entry for the queue worker, only `people_profile_reconcile`.
So a single transient generation failure strands a campaign until a human presses resume.

Whether Anchor's deployment carries a queue cron that this recreation lacks cannot be checked;
their project is unreachable.

**Error text is masked, and it misleads.** The job's `last_error` reads "AI service temporarily
unavailable. Please try again in a few minutes." The actual asset failure was "AI returned
invalid JSON — please retry". `sanitizeUpstreamError` in `_shared/utils.ts` flattens a
schema/parse failure into a generic availability message, which points debugging at an outage
that did not happen.
