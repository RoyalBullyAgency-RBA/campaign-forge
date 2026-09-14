---
name: git-guardrails
description: Set up safeguards for dangerous Git operations in the current coding agent. Use when the user requests Git safety rules or command blocking; distinguish guidance from enforced hooks.
---

# Git guardrails

Establish requested safeguards against `git push`, `git reset --hard`,
`git clean -f` / `-fd`, `git branch -D`, and blanket checkout/restore operations.

1. Identify the host and repository or user-level scope. Preserve existing settings.
2. For enforced blocking, inspect the host's documented permissions or hooks.
   Configure only supported mechanisms. If unavailable, explain that repository
   instructions provide behavioral guidance, not enforcement.
3. Record requested repository guidance in `AGENTS.md`. Do not install machine-wide
   restrictions from a repository-only request.
4. Verify using non-executing hook input or a documented dry run. Never actually
   push, discard files, or delete a branch just to test blocking.
5. Report configuration, verification, and enforcement limitations.

The original Claude Code recipe is preserved in
[references/claude-code.md](references/claude-code.md), with its unchanged helper at
[scripts/block-dangerous-git.sh](scripts/block-dangerous-git.sh). Read the recipe
only when installing for Claude Code, and verify current host compatibility.
The helper matches command strings; it is not a complete shell parser or sandbox.
Migrating these skills does not install the hook or enable command blocking.
