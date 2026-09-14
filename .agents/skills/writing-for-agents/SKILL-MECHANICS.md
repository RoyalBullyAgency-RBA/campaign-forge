# Skill mechanics

The skill-specific branch of [`writing-for-agents`](SKILL.md): what changes when the document is a skill — frontmatter, the invocation choice, and router skills. Everything else about writing it is the universal reference in `SKILL.md`.

## Invocation

Every skill keeps a `name` and `description`. Invocation has two choices:

- A **model-invoked** skill may be selected when its description fits. Omit
  `metadata.invocation: explicit`; write a description with meaningful triggers.
  Users and authorized workflows may also reach it directly.
- A **user-invoked** skill starts at the user's request. Set
  `metadata.invocation: explicit` and retain a concise description. Preserve
  `policy.allow_implicit_invocation: false` in `agents/openai.yaml`. The optional
  Claude exporter translates this repository convention to its native setting.

Pick model-invocation when the agent should reach the skill on its own. If it
starts only by request, make it user-invoked. Discovery and context cost depend on
the host; do not promise zero context load or permanently loaded descriptions.

An authorized workflow may load its named dependencies. Keep shared references
in one place and link to them. See `docs/agents/skill-runtime.md` for execution rules.

## Splitting by invocation

The invocation cut of splitting (the sequence cut lives in `SKILL.md`): split off a model-invoked skill when you have a distinct leading word that should trigger it on its own — a trigger word you actually use in your prompts — or another skill must reach it. Its discovery cost depends on the host, so that independent reach has to be worth it.

## Router skills

A **router skill** names the workflows and explains when each fits, so the human
has one entry point to remember. It recommends a phase; it does not start a new
user-invoked workflow merely because it recommended it.
