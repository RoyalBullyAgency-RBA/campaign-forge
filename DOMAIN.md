# Campaign Forge — Domain Model

The model: what the entities are, what owns what, and where today's schema and the business
may not line up. The glossary lives in `GLOSSARY.md`; decisions live in `docs/adr/`. This file
is the place for gaps that are known and not yet closed.

**Anything here that the user has not explicitly confirmed is labelled as unconfirmed.** A
question raised while thinking out loud is not a requirement, and must not be written up as
one — see Open question 1, which was.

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
- **Team** — a set of people who collaborate and pool their work. Membership takes the union
  of every member's work rather than partitioning it; see Open question 1.

## Open question 1 — everything is scoped per-user, and whether that is a problem is undecided

**Status: raised in exploration, never confirmed, not being acted on.**

An earlier version of this section was titled "there is no Client, and the business needs one"
and described Royal Bully as an agency with a portfolio of home-services contractors whose data
must never mix. That was an agent inference built on an offhand remark, not a decision. Checked
directly on 2026-09-16: _"I'm not sure if there is a client at all, I just merely said it."_

The stated direction is the opposite: work with Avatar, Product, Brand Kit, Campaign and Team
as they already stand, in no particular hierarchy, add nothing, and make the existing pipeline
work. **No Client entity is planned.**

What follows is kept only because the schema facts are verified and would matter if the
question were ever reopened. None of it is a requirement.

**What the schema does.** There is no `clients` table among the 51 in the live database.
Ownership is per-user:

| Table | Scoped by |
| --- | --- |
| `avatars`, `products`, `campaigns`, `standalone_assets` | `user_id` |
| `brand_kits` | `owner_id` (a user) |
| `people_profiles`, `people_profile_connections`, `people_profile_revocation_events` | `team_id` |
| `team_files`, `team_invitations` | `team_id` — the Team's own content and membership |

**A Team could not serve as a per-client boundary, if one were ever wanted.** Two independent
reasons, both verified:

1. **One user owns at most one team.** `src/hooks/useTeam.ts:55-56` queries
   `.eq("owner_id", userId).maybeSingle()`. A second owned team makes that throw. Three
   separate clients could not be three Teams.
2. **Team membership pools work rather than partitioning it.**
   `src/pages/user/AvatarsPage.tsx:124` fetches `.in("user_id", allIds)` — the union of every
   member's Avatars. That is collaboration semantics: colleagues sharing one pile. A client
   boundary needs the opposite.

There *is* a `TeamSwitcher` (`src/components/team/TeamSwitcher.tsx`) backed by
`profiles.active_team_id`, so the "switch working context" control exists in the UI. Only its
backing concept is wrong.

**Where the question came from.** Campaign Forge is a replication of Anchor Software's Campaign
Generator (see `GLOSSARY.md`). Anchor markets its own product — one company, one brand — and for
that shape `user_id` scoping is exactly right. The question only arises if Campaign Forge is
ever pointed at several separate brands at once. Whether it ever will be is unanswered, and
the app is not broken either way.

**Anchor's schema will never be available for comparison.** Anchor lost access to their own
Lovable project — a forgotten password — which is why this recreation was commissioned in the
first place. Their deployed infrastructure keeps serving (7 of 8 edge functions probed on
`jkopmlyqlemobalimyjm` still answer), but nobody can get into the project to read or change
it. There is no reference implementation to copy and there will not be one. The Client design
is ours to make from scratch.

**If this is ever reopened**, `/grill-with-docs` is the route — it interviews and writes the
ADR in one pass. Do not reopen it on an agent's initiative.

One fact worth preserving for whoever does. As of 2026-09-16 the tables hold 1 Avatar, 1
Product, 1 Campaign, 12 Campaign Assets, 1 Brand Kit, 1 Team and 2 auth users — **all of it
the pipeline test in Open question 2** ("The 'Unplug to Reconnect' Initiative", Avatar "Agency
Alex", Product "Alex Agency: Scale-as-a-Service"). That data is disposable, so re-scoping would
be cheap today and gets more expensive at the first row someone would mind losing.

_An earlier version of this section said every table above held zero rows. That was true when
written and is not now._

## Open question 2 — the queue works, but nothing restarts it

**Status: confirmed defect, verified against the live database.**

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
