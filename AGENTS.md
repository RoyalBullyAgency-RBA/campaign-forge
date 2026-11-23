# Campaign Forge

Generates marketing content with AI. Uses pnpm.

- One live database serves dev, preview and tests. `supabase/migrations/` cannot rebuild it.
- Edge functions go live only when Lovable's agent is asked to deploy them.
- Keep Lovable connected to this GitHub repo: reconnecting creates a new repo and orphans this one.

## Agent skills

### Issue tracker

Issues live in this repo's GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

- `needs-triage`: not evaluated yet
- `needs-info`: waiting on more information
- `ready-for-agent`: fully specified, an agent can build it
- `ready-for-human`: needs a person to do it
- `wontfix`: will not be done

### Domain docs

Single-context. See `docs/agents/domain.md`.
