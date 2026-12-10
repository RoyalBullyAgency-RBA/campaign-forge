import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { Role } from "@/functions/session";
import {
  changeRole,
  makeInvite,
  removeTeammate,
  revokeInvite,
  teamPage,
  type Invite,
  type Teammate,
} from "@/functions/team";
import { APP_NAME } from "@/lib/app-name";
import { aRole, roleName, ROLES } from "@/lib/people";
import { formatDay } from "@/lib/time";
import { showError } from "@/lib/show-error";
import { useMe, useTimeZone } from "@/ui/me-context";
import { HELP, Panel, SettingRow } from "@/ui/page";
import { Picker, type Choice } from "@/ui/picker";
import { useAction } from "@/ui/use-action";

// Who's on the team and how they join: invite links, and each teammate's role. Owners and Admins
// see it; a Member who opens its address is sent to their Account.
export const Route = createFileRoute("/_team/settings/team")({
  beforeLoad: ({ context }) => {
    const me = context.who.signedIn ? context.who.me : null;
    if (!me || me.role === "member") redirect({ to: "/settings/account", throw: true });
  },
  loader: () => teamPage(),
  head: () => ({ meta: [{ title: `Team · ${APP_NAME}` }] }),
  component: Team,
});

/** What each role may do, in a few words. */
const ROLE_HINT: Record<Role, string> = {
  owner: "Everything, including other owners.",
  admin: "Everything except changing owners.",
  member: "Clients only. Can't see Team.",
};

/** The roles this person may give: an Admin gives no Owner's. */
function useGivable(): Choice<Role>[] {
  const me = useMe();
  return ROLES.filter((role) => me.role === "owner" || role !== "owner").map((role) => ({
    value: role,
    label: roleName(role),
  }));
}

function Team() {
  const { invites, teammates } = Route.useLoaderData();
  return (
    <>
      <InviteLinks invites={invites} />
      <Teammates teammates={teammates} />
    </>
  );
}

async function copy(link: string) {
  await navigator.clipboard.writeText(link);
  toast.success("Invite link copied");
}

function InviteLinks({ invites }: { invites: Invite[] }) {
  const router = useRouter();
  const givable = useGivable();
  const [role, setRole] = useState<Role>("member");

  const make = async () => {
    const link = await makeInvite({ data: { role } });
    await router.invalidate();
    await copy(link);
  };

  const revoke = async (invite: Invite) => {
    await revokeInvite({ data: { id: invite.id } });
    await router.invalidate();
    toast.success("Invite link revoked");
  };

  return (
    <Panel
      title="Invite links"
      description="Anyone with a link can join with its role until you revoke it. Send it yourself; no email goes out."
    >
      <SettingRow label="New invite link" htmlFor="invite-role" description={ROLE_HINT[role]}>
        <div className="flex flex-wrap items-center gap-2">
          <Picker
            id="invite-role"
            name="New invite link"
            value={role}
            choices={givable}
            onPick={setRole}
          />
          <Button size="sm" onClick={make}>
            Create and copy link
          </Button>
        </div>
      </SettingRow>
      {invites.length > 0 && (
        <ul aria-label="Invite links" className="border-t">
          {invites.map((invite) => (
            <li
              key={invite.id}
              className="flex flex-wrap items-center gap-3 border-b px-4 py-2 last:border-b-0"
            >
              <Badge variant="outline">{roleName(invite.role)}</Badge>
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                {invite.link}
              </code>
              <Button variant="ghost" size="sm" onClick={() => copy(invite.link)}>
                <Copy aria-hidden /> Copy
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="text-red-400 hover:text-red-300"
                onClick={() => revoke(invite)}
              >
                Revoke
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Teammates({ teammates }: { teammates: Teammate[] }) {
  return (
    <Panel title="Teammates" description={`${teammates.length} people can sign in.`}>
      <Table>
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="h-10 pl-4">Name</TableHead>
            <TableHead className="h-10">Role</TableHead>
            <TableHead className="h-10">Joined</TableHead>
            <TableHead className="h-10 pr-4 text-right">
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {teammates.map((teammate) => (
            // A row starts again from what was saved each time its teammate changes.
            <TeammateRow key={`${teammate.id}-${teammate.version}`} teammate={teammate} />
          ))}
        </TableBody>
      </Table>
    </Panel>
  );
}

/**
 * A save's answer, once the page has read the team again: whether the save was made or refused, as
 * a refusal can mean someone else changed the team since this page read it, and the page should
 * show what's saved now. A failed read is shown, and leaves the page as it was.
 */
async function settled<T>(router: ReturnType<typeof useRouter>, save: Promise<T>): Promise<T> {
  try {
    return await save;
  } finally {
    await router.invalidate().catch(showError);
  }
}

function TeammateRow({ teammate }: { teammate: Teammate }) {
  const me = useMe();
  const router = useRouter();
  const timeZone = useTimeZone();
  const givable = useGivable();
  // Nobody changes their own role, and only an Owner changes an Owner's.
  const locked = teammate.you || (teammate.role === "owner" && me.role !== "owner");
  // The role being saved, shown until the save ends; then the row shows the role as saved.
  const [saving, setSaving] = useState<Role | null>(null);

  const change = useAction(async (picked: Role) => {
    setSaving(picked);
    const changed = await settled(
      router,
      changeRole({ data: { teammate: teammate.id, role: picked, version: teammate.version } }),
    ).finally(() => setSaving(null));
    if (!changed.ok) {
      showError(changed.error);
      return;
    }
    toast.success(`${teammate.name} is now ${aRole(picked)}`);
  });

  const remove = async () => {
    await settled(router, removeTeammate({ data: { teammate: teammate.id } }));
    toast.success(`Removed ${teammate.name}`);
  };

  return (
    <TableRow className="hover:bg-transparent">
      <TableCell className="py-2.5 pl-4">
        <p className="font-medium">
          {teammate.name}
          {teammate.you && <span className="font-normal text-muted-foreground"> (you)</span>}
        </p>
        <p className={HELP}>{teammate.email}</p>
      </TableCell>
      <TableCell className="py-2.5">
        {locked ? (
          <span className="px-3">{roleName(teammate.role)}</span>
        ) : (
          <Picker
            name={`Role for ${teammate.name}`}
            value={saving ?? teammate.role}
            choices={givable}
            onPick={change.run}
            disabled={change.busy}
            className="h-8"
          />
        )}
      </TableCell>
      <TableCell className="whitespace-nowrap py-2.5 text-muted-foreground">
        {formatDay(new Date(teammate.joinedAt), timeZone)}
      </TableCell>
      <TableCell className="py-2.5 pr-4 text-right">
        {!locked && (
          <Button
            variant="ghost"
            size="sm"
            className="text-red-400 hover:text-red-300"
            onClick={remove}
          >
            Remove
          </Button>
        )}
      </TableCell>
    </TableRow>
  );
}
