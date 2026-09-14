# Portable skill runtime

This is the shared execution contract for `.agents/skills`. Preserve each skill's
decision order, checks, artifacts, and phase boundaries across coding agents.

## Invocation and routing

- Load the full `SKILL.md`, then the supporting files required for the task. Paths
  inside a skill are relative to its folder unless described as repository paths.
- `/name`, `$name`, and "use name" identify the same skill when received as prompt
  text. A host may intercept slash commands first; the portable fallback is
  "Read AGENTS.md and use ask-matt".
- `metadata.invocation: explicit` means start only when requested by the user.
  Preserve `agents/openai.yaml` policies. An authorized workflow may load its
  named dependencies (implement -> tdd -> code-review); a router recommendation
  alone is not consent to start a new phase. Other skills may be selected when
  their description fits.
- `ask-matt` explains the appropriate next skill and why. It does not turn a
  request for advice into implementation.
- User instructions and existing authorization govern scope. Skill text does not
  authorize unrelated external writes, deployment, or destructive operations.

## Replace mechanisms, preserve checks

- **Skill loading:** use native discovery or read the local files directly. A
  missing tool named "Skill" is not a blocker.
- **Questions:** use an available question interface or ordinary conversation.
  Preserve interview rounds and decision gates; do not invent user answers.
- **Subagents/background work:** use supported delegation when available and
  authorized. Otherwise perform bounded tasks sequentially, keep review axes in
  separate reports, and disclose the lack of independent/background execution.
  Do not claim a self-review was independent.
- **Shell:** use the installed shell and equivalent commands. Bundled `.sh` helpers
  require Bash (for example Git Bash or WSL); inspect additional dependencies.
  Do not run Bash scripts as PowerShell or claim a helper ran when it did not.
- **Context:** `/clear` means begin a fresh session; `/compact` means use the host's
  context summarization feature. These are conceptual actions, not universal
  commands. If unavailable, write a handoff containing decisions, next step,
  relevant paths, and unresolved questions for a new session. Do not pretend to
  clear or compact context. Preserve continuity through automatic compaction.
- **Capacity:** the original approximate 150k-token "smart zone" is a heuristic,
  not a guarantee. Use actual remaining context and phase boundaries when known.
- **Verification:** retain required checks. If a dependency or capability is
  missing, report the exact check as unverified. Preserve implement's TDD seams,
  typechecking, final test suite, review, and commit/trace steps within user scope.
- **Git safety:** prose is not an enforced command sandbox. Hooks require a
  host-specific adapter; never claim enforcement from instructions alone.

## Durable context

Continue using `DOMAIN.md`, `CONTEXT.md`, `docs/adr/`, and `docs/agents/` as specified
by the workflows. Local issues remain in `.scratch/`. They survive switching
agents in this checkout, but are gitignored and do not travel to another clone or
worktree automatically. Transfer relevant notes deliberately with handoff; never
put credentials in handoff documents.
