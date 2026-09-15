# Campaign Forge lives in one repository, with one remote and one trunk

This checkout used to carry two remotes pointing at two different GitHub repos:
`origin` → `RoyalBullyAgency-RBA/campaign-forge`, the original import, and `lovable` →
`RoyalBullyAgency-RBA/campaign-master-craft`, created by Lovable's git sync. Nothing
reconciled them, and deciding which was canonical was deferred for weeks.

`campaign-master-craft` won, because it is the one Lovable syncs with and Lovable hosts the
product. `campaign-forge` was **deleted on GitHub on 2026-09-15**. That was safe to do and
the check is repeatable: it had exactly one branch at one commit, `2844d43`, and that commit
is a direct ancestor of `campaign-master-craft`'s history — so it held nothing that the
surviving repo does not. A `--mirror` clone was taken first and sits at
`C:\Users\Anon\Code\Work\_backups\campaign-forge-origin.git`.

The alternative was to keep it archived as a read-only mirror. We rejected that because the
name `campaign-forge` is the product's actual name, and holding it hostage to a dead repo
meant living with `campaign-master-craft` — a slug Lovable auto-generated — forever. Renaming
the surviving repo onto the freed name is the follow-up, and is blocked only on repository
Admin rights.

The layout now matches the sibling ValHolla repo deliberately: **one remote called `origin`,
one trunk called `main`**. Two repos with the same stack and the same Lovable relationship
should not have two different shapes; every difference is something a person has to hold in
their head.

**What this is hard to reverse about:** the GitHub repo is gone, and with it any issues, stars
or watchers it carried (it had none). The mirror restores code, not GitHub metadata.

**The rule that comes with it:** never disconnect the Lovable project from GitHub in order to
reconnect it. Lovable's documentation states that reconnecting creates a *new* repository and
leaves the existing one orphaned — which would recreate exactly the two-repo mess this
decision ended. Renaming on GitHub is safe; transferring to another org is not.

---

**Update, 2026-09-16.** The follow-up rename happened. `stefan1575` was made an organization
owner, `campaign-master-craft` was renamed to `campaign-forge`, and Lovable's sync followed it
without intervention, as its documentation said it would. The local remote URL was updated to
match; GitHub's redirect means the old URL would have kept working either way. Names above are
left as they were written, because they describe the repository as it was when the decision
was taken.
