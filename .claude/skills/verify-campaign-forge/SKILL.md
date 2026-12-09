---
name: verify-campaign-forge
description: Show a Campaign Forge change working in a real browser, with screenshots and a video as proof. Use after changing anything a user could see, or when asked to prove, verify or demo a change.
---

# Verify a Campaign Forge change

Proof is a browser journey in `tests/e2e/` that does what a person would do, run against the real app,
the local database and a fake ElevenLabs. A passing journey plus its screenshots is the proof.

## 1. Launch

- Docker must be running. Start the local database once: `bun run db:start`. It applies
  `supabase/migrations/` and seeds four users (password `password123`): `owner@`, `admin@`,
  `member@` and `outsider@campaign-forge.test`. `outsider` is signed up but not on the team.
- Nothing else to start. Playwright starts the fake ElevenLabs (port 54400) and the app
  (`vite dev --mode local-db`, port 4310, reading `.env.local-db`).

## 2. Doctor

If a run fails before the first step:

- `Sign-in as … failed`, or the app shows a network error: the database isn't up. `bun run db:start`.
- Timed out waiting for the web server: something else holds port 4310 or 54400. Stop it.
- Don't run the app with `--mode test`. TanStack Start then answers every page with 404.

## 3. Drive

- Add or extend a journey in `tests/e2e/`. Use `signIn`, `toasted`, `expectLoaded` and
  `fakeRequests` from `tests/e2e/helpers.ts`.
- Find things the way a person does: by role and visible name (`getByRole`, `getByLabel`), scoped to
  a profile section with `page.locator("#business")` etc. Pass `{ exact: true }` when one label is
  part of another ("Phones 1" vs "Label for Phones 1").
- Call `shot("step-name")` at each moment worth seeing, after waiting for what that moment shows:
  a shot taken while the page still loads is a picture of an empty page. `shot("name", other)`
  takes it of another page the journey opened, such as a second person's.
- Every journey needs at least one shot, and every screen needs a shot in some journey, or the
  check fails and says which (`bun run proof:check`, rules in `tests/proof/proof.ts`).
- Steer the fake through names: a cloned voice named with "library" is refused, one with "verify"
  needs verification.

## 4. Evidence

- Every run of the journeys takes the screenshots. `bun run proof` also records a video of each,
  then holds the run to the proof rules. Or one file:
  `PROOF=1 bunx playwright test tests/e2e/clients.spec.ts`.
- Output: `.proof/runs/<journey>/NN-step.png` and `video.webm`, and `.proof/proof.json`, which
  lists each journey with its screenshots in order. A failed journey also leaves
  `test-failed-1.png`, `error-context.md` (page snapshot) and `trace.zip`
  (`bunx playwright show-trace <path>`).
- Open the screenshots and look at them before you call the change done. A green run with a broken
  layout is not proof.
- On GitHub, every CI run uploads `.proof/` as the `proof` artifact.

## 5. Cleanup

- Journeys make clients with unique names and leave them. `bun run db:reset` wipes the local database
  back to the seed.
- `.proof/` is gitignored. Delete it when you like.
