---
name: verify-campaign-forge
description: Show a Campaign Forge change working in a real browser, with screenshots and a video as proof. Use after changing anything a user could see, or when asked to prove, verify or demo a change.
---

# Verify a Campaign Forge change

Proof is a browser journey in `tests/e2e/` that does what a person would do, run against the real app,
this checkout's own database and a fake ElevenLabs. A passing journey plus its screenshots is the proof.

## 1. Launch

- Docker must be running. Nothing else is started by hand or left running.
- `node scripts/test.ts tests/e2e/<file>.spec.ts <junit report>` starts a fresh database, the fake
  ElevenLabs and the app, all on free ports, runs that file's journeys, then deletes what it
  started. `node scripts/check.ts` does the same for everything.
- The database is built from `supabase/migrations/` with the rows in `supabase/rows/`: four users
  (password `password123`), `owner@`, `admin@`, `member@` and `outsider@campaign-forge.test`, and
  one client, Harbor Dental. `outsider` is signed up but not on the team.
- To click through the app yourself: `node scripts/dev.ts`. It prints the app's address, and
  deletes its database when you stop it.

## 2. Doctor

If a run fails before the first step:

- `The database didn't build`: Docker isn't running, or a migration failed over the rows before
  it. The lines above it name the migration.
- `… makes the table … with no rows`: add the rows the message asks for to `supabase/rows/`.
- `… isn't set`: Playwright was started on its own. Run journeys through `scripts/test.ts`, which
  gives them the database and the ports.
- Don't run the app with `--mode test`. TanStack Start then answers every page with 404.

## 3. Drive

- Add or extend a journey in `tests/e2e/`. Use `signIn`, `newClient`, `toasted`, `expectLoaded`
  and `fakeRequests` from `tests/e2e/helpers.ts`.
- Find things the way a person does: by role and visible name (`getByRole`, `getByLabel`), scoped to
  a profile section with `page.locator("#business")` etc. Pass `{ exact: true }` when one label is
  part of another ("Phones 1" vs "Label for Phones 1").
- Call `shot("step-name")` at each moment worth seeing, after waiting for what that moment shows:
  a shot taken while the page still loads is a picture of an empty page. `shot("name", other)`
  takes it of another page the journey opened, such as a second person's.
- Each shot, and the page a journey ends on, is also checked for whether everyone can use it
  (contrast, names, labels). A failure says `Not usable by everyone at "<step>"` and what to fix.
- A journey fits the runner's own time limit. One that doesn't is two journeys: lint fails a raised
  limit, a sleep and a retry.
- Every journey needs at least one shot, and every screen needs a shot in some journey, or the
  check's last step fails and says which (rules in `tests/proof/proof.ts`).
- Steer the fake through names: a cloned voice named with "library" is refused, one with "verify"
  needs verification.

## 4. Evidence

- Every run of the journeys takes the screenshots. With `PROOF=1` set it also records a video of
  each: `PROOF=1 node scripts/check.ts`.
- Output: `.proof/runs/<journey>/NN-step.png` and `video.webm`, and `.proof/proof.json`, which
  lists each journey with its screenshots in order. A failed journey also leaves
  `test-failed-1.png`, `error-context.md` (page snapshot) and `trace.zip`
  (`bunx playwright show-trace <path>`).
- Open the screenshots and look at them before you call the change done. A green run with a broken
  layout is not proof.
- On GitHub, every CI run uploads `.proof/` as the `proof` artifact. Those are the screenshots that
  count.

## 5. Cleanup

- Nothing to clean: every run's database is deleted when it ends. A run that was killed leaves one
  behind; the next run in that folder deletes it first.
- `.proof/` is gitignored. Delete it when you like.
