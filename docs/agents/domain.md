# Domain Docs

How the engineering skills should consume this repo's domain documentation when exploring the codebase.

## Before exploring, read these

- **`DOMAIN.md`** at the repo root — the model, and the recorded divergences between it
  and today's schema.
- **`CONTEXT.md`** at the repo root — the glossary.
- **`docs/adr/`** — read ADRs that touch the area you're about to work in.

If any of these files don't exist, **proceed silently**. Don't flag their absence; don't suggest creating them upfront. The `/domain-modeling` skill (reached via `/grill-with-docs` and `/improve-codebase-architecture`) creates them lazily when terms or decisions actually get resolved.

All three exist as of 2026-09-16: `DOMAIN.md`, `CONTEXT.md`, and `docs/adr/` (0001-0004).

`DOMAIN.md` and `CONTEXT.md` do different jobs and must not merge. `CONTEXT.md` is a
glossary and nothing else — what a word means, which synonyms to avoid. `DOMAIN.md` holds
the model: entities, what owns what, and gaps that are known and not yet closed. A finding
like "the schema has no Client concept but the business needs one" belongs in `DOMAIN.md`:
it is not a definition, and not yet a decision, so it is neither a glossary entry nor an
ADR. It becomes an ADR when the decision is taken.

## File structure

This is a single-context repo — one model, one glossary, and one ADR directory, all at the root:

```
/
├── DOMAIN.md
├── CONTEXT.md
├── docs/adr/
│   ├── 0001-event-sourced-orders.md
│   └── 0002-postgres-for-write-model.md
└── src/
```

Do not introduce per-context `CONTEXT.md` files or a root `CONTEXT-MAP.md`. This repo is a
single Vite SPA with no workspaces or packages, so the multi-context layout does not apply.

## Use the glossary's vocabulary

When your output names a domain concept (in an issue title, a refactor proposal, a hypothesis, a test name), use the term as defined in `CONTEXT.md`. Don't drift to synonyms the glossary explicitly avoids.

If the concept you need isn't in the glossary yet, that's a signal — either you're inventing language the project doesn't use (reconsider) or there's a real gap (note it for `/domain-modeling`).

## Flag ADR conflicts

If your output contradicts an existing ADR, surface it explicitly rather than silently overriding:

> _Contradicts ADR-0007 (event-sourced orders) — but worth reopening because…_
