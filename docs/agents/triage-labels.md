# Triage Labels

The skills speak in terms of five canonical triage roles. This file maps those roles to the actual label strings used in this repo's issue tracker.

| Label in mattpocock/skills | Label in our tracker | Meaning                                  |
| -------------------------- | -------------------- | ---------------------------------------- |
| `needs-triage`             | `needs-triage`       | Maintainer needs to evaluate this issue  |
| `needs-info`               | `needs-info`         | Waiting on reporter for more information |
| `ready-for-agent`          | `ready-for-agent`    | Fully specified, ready for an AFK agent  |
| `ready-for-human`          | `ready-for-human`    | Requires human implementation            |
| `wontfix`                  | `wontfix`            | Will not be actioned                     |

When a skill mentions a role (e.g. "apply the AFK-ready triage label"), use the corresponding label string from this table.

Edit the right-hand column to match whatever vocabulary you actually use.

## Current state on the tracker

`wontfix` already exists on `RoyalBullyAgency-RBA/campaign-master-craft`, from GitHub's
stock label set (white, "This will not be worked on"). Apply it rather than creating a
duplicate.

The other four — `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human` — do
not exist yet. Create them on first use with `gh label create <name> --description "..."`.
