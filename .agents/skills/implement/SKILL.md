---
name: implement
description: "Implement a piece of work based on a spec or set of tickets."
metadata:
  invocation: explicit
---

Implement the work described by the user in the spec or tickets.

Use /tdd where possible, at pre-agreed seams.

Run typechecking regularly, single test files regularly, and the full test suite once at the end.

Once done, use /code-review to review the work.

Commit your work to the current branch.

## Close the trace before you finish

A ticket whose commit nobody can find is a ticket a later session has to re-derive from
scratch. After committing, and before reporting done:

1. Read back the short SHAs you just produced — `git log --oneline <base>..HEAD`.
2. On the ticket file, set `Status: resolved` and fill in the `Landed:` line with those
   SHAs, newest last. If the ticket closed without code — not reproducible, refused,
   folded into another — write `Landed: nothing` and say why in the body.
3. Append a one-entry pointer to the effort map's **Decisions so far**: the ticket number,
   the SHA, and the gist. Pointers only — the map holds no content of its own.
4. If the work changed something a later session would otherwise re-derive wrongly — a
   hypothesis you disproved, a measurement that misled you — record it in the map's
   "must not re-derive" notes. That is worth more than the diff.

See `docs/agents/issue-tracker.md` for the conventions.
