# .env is tracked, because publishable values are the only way Lovable can build

`src/integrations/supabase/client.ts` reads `VITE_SUPABASE_URL` and
`VITE_SUPABASE_PUBLISHABLE_KEY` and calls `createClient()` at module scope. Vite inlines
`import.meta.env.*` at build time. While `.env` was gitignored, Lovable's cloud build had no
source for those values, inlined them as `undefined`, and `createClient` threw
`supabaseUrl is required` before React mounted. Both the preview and the published site at
`campaign-master-craft.lovable.app` rendered a blank dark page, publicly, for days.

**`.env` is now tracked.** It holds the project ref, the Supabase URL and the publishable
(anon) key, and nothing else.

The alternative was to paste the values into a local `.env` by hand and leave the file
ignored. We rejected it because it cannot fix the published site: Lovable Cloud secrets feed
`Deno.env.get()` inside edge functions, which is a different mechanism from Vite's build-time
inlining, and this stack has no other channel for frontend variables. A local-only paste fixes
`npm run dev` and nothing else. It also has to be redone by hand whenever Lovable
re-provisions, with no signal when it goes stale — the trap the previous `.env` header
described, where local dev and the Lovable preview silently talked to different databases.

The security question was asked and answered concretely rather than assumed. `VITE_` is Vite's
opt-in marker meaning "compile this into the browser bundle"; the publishable key appears four
times in the JavaScript every anonymous visitor downloads. It cannot be secret and still let
the app function. Committing it to a private repo adds no exposure that serving the site does
not already create. Access control is the 165 RLS policies — verified during the change:
`rest/v1/profiles` returns `200 []` to the anon key, while a bogus key returns
`401 Invalid API key`.

This matches the sibling ValHolla repo, `dial-pro-suite`, which has no `.env` entry in its
`.gitignore` at all and whose `.env` has been committed three times by `gpt-engineer-app[bot]`,
Lovable's own bot. That is ADR-0002's principle — two repos with the same stack and the same
Lovable relationship should not have two different shapes — applied to environment handling.

**What this is hard to reverse about:** the project ref and publishable key are in git history
permanently. Removing them would mean rewriting history on a branch that is two-way synced
with Lovable. Neither value is secret, so the cost of leaving them is nil; the cost of a
mistaken *secret* landing there is not.

**The rule that comes with it:** `.env` carries publishable values only. Service-role keys,
`INTERNAL_FUNCTION_SECRET`, `LEONARDO_API_KEY`, Meta and People Cloner secrets go in Lovable
Cloud secrets and are read with `Deno.env.get(...)`. `.env.local` and `.env.*.local` remain
ignored for per-developer overrides. A pre-commit guard rejecting `service_role`, `sb_secret_`
and `SUPABASE_SERVICE_ROLE_KEY` in staged `.env` files is the obvious hardening and is not yet
in place.

**A distinction this decision forced into the open, recorded here because it cost real time:**
Lovable Cloud secrets and the Supabase Vault are two different stores. The first feeds
`Deno.env.get()` in edge functions. The second feeds `vault.decrypted_secrets`, which is what
the Postgres pg_cron dispatchers read. Postgres cannot see an edge function's environment, so
setting a value in one does nothing for the other. `INTERNAL_FUNCTION_SECRET` had been set
correctly in Cloud secrets while the Vault stayed empty, and the scheduler no-opped silently
1,433 times as a result (issue #1).
