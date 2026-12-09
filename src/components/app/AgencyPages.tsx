// Agency pages: Dashboard, Clients, and Settings (Account, Team).
import { Link, Navigate, useNavigate } from "@tanstack/react-router";
import { Check, CircleAlert, Copy, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { keys, team, useClients, useInvites, useTeam, useWrite } from "@/data/queries";
import { missingSentence, type ClientSummary } from "@/domain/clients";
import {
  ROLE_HINT,
  ROLE_LABEL,
  assignableRoles,
  canChange,
  canManage,
  isRole,
  type Role,
} from "@/domain/team";
import { shortDate, timeAgo } from "@/lib/clock";

import { useMember } from "./me";
import { ClientBadge, NewClientDialog } from "./Shell";
import { Badge, Hint, PageHeader, Panel, SectionLayout, SettingRow } from "./ui";
import { Loading, QueryError } from "./status";

function ProfileLink({ c, className }: { c: ClientSummary; className?: string }) {
  return (
    <Link
      to="/clients/$clientId/profile"
      params={{ clientId: c.id }}
      className={
        className ??
        "text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
      }
    >
      {c.name}
    </Link>
  );
}

function ReadyCell({ c }: { c: ClientSummary }) {
  return c.missing.length === 0 ? (
    <Badge>
      <Check className="h-3 w-3" aria-hidden /> Ready
    </Badge>
  ) : (
    <span className="text-muted-foreground">{missingSentence(c.missing)}</span>
  );
}

function ToCheck({ n }: { n: number }) {
  return n ? (
    <span className="inline-flex items-center gap-1 font-medium text-warning">
      <CircleAlert className="h-3.5 w-3.5" aria-hidden />
      <span className="tabular-nums">{n}</span>
    </span>
  ) : (
    <span className="text-muted-foreground">None</span>
  );
}

// ---- Dashboard: quiet. What isn't ready, what to check, what changed. ----

export function DashboardPage() {
  const query = useClients();
  if (query.isPending) return <Loading />;
  if (query.isError) return <QueryError error={query.error} />;
  const list = query.data;
  const notReady = list.filter((c) => c.missing.length > 0);
  const checks = list.filter((c) => c.unsureCount > 0);
  const recent = [...list]
    .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
    .slice(0, 5);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          list.length === 0
            ? "No clients yet. Add one from Clients."
            : notReady.length === 0
              ? `All ${list.length} clients are ready for content.`
              : `${list.length - notReady.length} of ${list.length} clients are ready for content.`
        }
      />
      <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-8">
          <Panel
            title="Not ready yet"
            description="A client is ready once it has the name in content and a phone number."
          >
            {notReady.length === 0 ? (
              <Hint className="px-4 py-3">Every client has both.</Hint>
            ) : (
              <ul className="divide-y">
                {notReady.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <ClientBadge name={c.name} />
                    <div className="min-w-0 flex-1">
                      <ProfileLink c={c} />
                      <Hint>{missingSentence(c.missing)}</Hint>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link
                        to="/clients/$clientId/profile"
                        params={{ clientId: c.id }}
                        search={{ edit: 1 }}
                      >
                        Add details
                      </Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Recently edited">
            {recent.length === 0 ? (
              <Hint className="px-4 py-3">Nothing edited yet.</Hint>
            ) : (
              <ul className="divide-y">
                {recent.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 px-4 py-3">
                    <ClientBadge name={c.name} />
                    <ProfileLink
                      c={c}
                      className="min-w-0 flex-1 truncate text-sm font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span className="shrink-0 text-[0.8125rem] text-muted-foreground">
                      {timeAgo(c.updatedAt)} by {c.updatedBy}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
        <Panel title="Facts to check" description="Entries someone marked not sure.">
          {checks.length === 0 ? (
            <Hint className="px-4 py-3">Nothing is marked not sure.</Hint>
          ) : (
            <ul className="divide-y">
              {checks.map((c) => (
                <li key={c.id} className="flex items-center justify-between gap-3 px-4 py-3">
                  <ProfileLink c={c} />
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-warning">
                    <CircleAlert className="h-3.5 w-3.5" aria-hidden />
                    {c.unsureCount} to check
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Panel>
      </div>
    </>
  );
}

// ---- Clients ----

export function ClientsPage() {
  const query = useClients();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  if (query.isPending) return <Loading />;
  if (query.isError) return <QueryError error={query.error} />;
  const list = query.data;
  const open = (c: ClientSummary) =>
    void navigate({ to: "/clients/$clientId/profile", params: { clientId: c.id } });
  return (
    <>
      <PageHeader
        title="Clients"
        description={`${list.length} client${list.length === 1 ? "" : "s"}.`}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New client
          </Button>
        }
      />
      <div className="overflow-hidden rounded-lg border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-4">Client</TableHead>
              <TableHead>Ready</TableHead>
              <TableHead>To check</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="pr-4">Last edited</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {list.length === 0 && (
              <TableRow className="hover:bg-transparent">
                <TableCell colSpan={5} className="px-4 py-6 text-center text-muted-foreground">
                  No clients yet. Add the first with New client.
                </TableCell>
              </TableRow>
            )}
            {list.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" onClick={() => open(c)}>
                <TableCell className="py-2.5 pl-4">
                  {/* Only keeps a click on the link from also opening the row. */}
                  <span
                    role="presentation"
                    className="flex items-center gap-2.5"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <ClientBadge name={c.name} />
                    <ProfileLink c={c} />
                  </span>
                </TableCell>
                <TableCell>
                  <ReadyCell c={c} />
                </TableCell>
                <TableCell>
                  <ToCheck n={c.unsureCount} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">
                  {shortDate(c.createdAt)}
                </TableCell>
                <TableCell className="whitespace-nowrap pr-4 text-muted-foreground">
                  {timeAgo(c.updatedAt)} by <span className="text-foreground">{c.updatedBy}</span>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </>
  );
}

// ---- Agency Settings ----

function SettingsFrame({ children }: { children: React.ReactNode }) {
  const me = useMember();
  const items = [
    { key: "account", label: "Account", to: "/settings/account" },
    ...(canManage(me.role) ? [{ key: "team", label: "Team", to: "/settings/team" }] : []),
  ];
  return (
    <>
      <PageHeader title="Settings" description="Your account and who's on the team." />
      <SectionLayout items={items}>{children}</SectionLayout>
    </>
  );
}

export function AccountPage() {
  const me = useMember();
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email);
  const [pw, setPw] = useState({ current: "", next: "" });
  const rename = useWrite(team.renameMe, () => [keys.me, keys.team]);
  const changeEmail = useWrite(team.changeEmail, () => [keys.me]);
  const changePassword = useWrite(team.changePassword, () => []);
  const dirty = name.trim() !== me.name || email.trim() !== me.email;

  const save = () =>
    Promise.all([
      name.trim() !== me.name &&
        rename.mutate([name], { onSuccess: () => toast.success("Name saved") }),
      email.trim() !== me.email &&
        changeEmail.mutate([email], {
          onSuccess: () => toast.success(`Confirmation link sent to ${email.trim()}`),
        }),
    ]);

  return (
    <SettingsFrame>
      <div className="space-y-8">
        <Panel
          title="Account"
          description="How you appear to the team, and where sign-in links go."
          footer={
            <Button
              size="sm"
              disabled={!dirty || !name.trim() || rename.isPending || changeEmail.isPending}
              onClick={save}
            >
              Save account
            </Button>
          }
        >
          <SettingRow label="Name" htmlFor="acc-name" end>
            <Input
              id="acc-name"
              className="h-9 md:max-w-xs"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </SettingRow>
          <SettingRow
            label="Email"
            htmlFor="acc-email"
            description="If you change it, we send a confirmation link to the new address first."
            end
          >
            <Input
              id="acc-email"
              type="email"
              className="h-9 md:max-w-xs"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </SettingRow>
        </Panel>
        <Panel
          title="Password"
          footer={
            <Button
              size="sm"
              disabled={!pw.current || pw.next.length < 8 || changePassword.isPending}
              onClick={() =>
                changePassword.mutate([me.email, pw.current, pw.next], {
                  onSuccess: () => {
                    setPw({ current: "", next: "" });
                    toast.success("Password changed");
                  },
                })
              }
            >
              Change password
            </Button>
          }
        >
          <SettingRow label="Current password" htmlFor="pw-current" end>
            <Input
              id="pw-current"
              type="password"
              autoComplete="current-password"
              className="h-9 md:max-w-xs"
              value={pw.current}
              onChange={(e) => setPw({ ...pw, current: e.target.value })}
            />
          </SettingRow>
          <SettingRow
            label="New password"
            htmlFor="pw-next"
            description="At least 8 characters."
            end
          >
            <Input
              id="pw-next"
              type="password"
              autoComplete="new-password"
              className="h-9 md:max-w-xs"
              value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
            />
          </SettingRow>
        </Panel>
        <Panel title="Sign out" description="Signs you out on this browser.">
          <SettingRow label="Signed in as" description={me.email} end>
            <SignOutButton />
          </SettingRow>
        </Panel>
      </div>
    </SettingsFrame>
  );
}

function SignOutButton() {
  const out = useWrite(team.signOut, () => [keys.me]);
  return (
    <Button variant="outline" size="sm" disabled={out.isPending} onClick={() => out.mutate([])}>
      Sign out
    </Button>
  );
}

const inviteLink = (token: string) => `${window.location.origin}/join/${token}`;

function RoleSelect({
  value,
  roles,
  onChange,
  id,
  label,
}: {
  value: Role;
  roles: Role[];
  onChange: (r: Role) => void;
  id?: string;
  label?: string;
}) {
  return (
    <Select value={value} onValueChange={(v) => isRole(v) && onChange(v)}>
      <SelectTrigger id={id} className="h-8 w-32" aria-label={label}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {roles.map((r) => (
          <SelectItem key={r} value={r}>
            {ROLE_LABEL[r]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TeamPage() {
  const me = useMember();
  const members = useTeam();
  const invites = useInvites();
  const [role, setInviteRole] = useState<Role>("member");
  const create = useWrite(team.createInvite, () => [keys.invites]);
  const revoke = useWrite(team.revokeInvite, () => [keys.invites]);
  const setRole = useWrite(team.setRole, () => [keys.team]);
  const remove = useWrite(team.removeMember, () => [keys.team]);
  if (!canManage(me.role)) return <Navigate to="/settings/account" replace />;

  const copy = (token: string) => {
    void navigator.clipboard.writeText(inviteLink(token)).then(
      () => toast.success("Invite link copied"),
      () => toast("Copy the link from the list below"),
    );
  };
  const roles = assignableRoles(me.role);

  return (
    <SettingsFrame>
      <div className="space-y-8">
        <Panel
          title="Invite links"
          description="Anyone with a link can join with its role until you revoke it. Send it yourself; no email goes out."
        >
          <SettingRow
            label="New invite link"
            htmlFor="invite-role"
            description={ROLE_HINT[role]}
            end
          >
            <div className="flex flex-wrap items-center gap-2">
              <RoleSelect id="invite-role" value={role} roles={roles} onChange={setInviteRole} />
              <Button
                size="sm"
                disabled={create.isPending}
                onClick={() =>
                  create.mutate([role, me.userId], { onSuccess: (i) => copy(i.token) })
                }
              >
                Create and copy link
              </Button>
            </div>
          </SettingRow>
          {invites.isError && <QueryError error={invites.error} />}
          {(invites.data ?? []).map((i) => (
            <div key={i.id} className="flex flex-wrap items-center gap-3 border-t px-4 py-2">
              <Badge>{ROLE_LABEL[i.role]}</Badge>
              <code className="min-w-0 flex-1 truncate font-mono text-xs text-muted-foreground">
                {inviteLink(i.token)}
              </code>
              <Button variant="ghost" size="sm" onClick={() => copy(i.token)}>
                <Copy aria-hidden /> Copy
              </Button>
              {(i.role !== "owner" || me.role === "owner") && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="text-destructive-text hover:text-destructive-text"
                  disabled={revoke.isPending}
                  onClick={() => revoke.mutate([i.id])}
                >
                  Revoke
                </Button>
              )}
            </div>
          ))}
        </Panel>
        <Panel
          title="Teammates"
          description={members.data ? `${members.data.length} people can sign in.` : undefined}
        >
          {members.isPending ? (
            <Loading />
          ) : members.isError ? (
            <QueryError error={members.error} />
          ) : (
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
                {members.data.map((m) => {
                  const changeable = canChange(me, m);
                  const you = m.userId === me.userId;
                  return (
                    <TableRow key={m.userId} className="hover:bg-transparent">
                      <TableCell className="py-2.5 pl-4">
                        <p className="font-medium">
                          {m.name}
                          {you && <span className="font-normal text-muted-foreground"> (you)</span>}
                        </p>
                        <Hint>{m.email}</Hint>
                      </TableCell>
                      <TableCell className="py-2.5">
                        {changeable ? (
                          <RoleSelect
                            value={m.role}
                            roles={roles}
                            label={`Role for ${m.name}`}
                            onChange={(r) =>
                              void setRole.mutate([m.userId, r], {
                                onSuccess: () => toast.success(`${m.name} is now ${ROLE_LABEL[r]}`),
                              })
                            }
                          />
                        ) : (
                          <span className="px-3">{ROLE_LABEL[m.role]}</span>
                        )}
                      </TableCell>
                      <TableCell className="whitespace-nowrap py-2.5 text-muted-foreground">
                        {shortDate(m.joinedAt)}
                      </TableCell>
                      <TableCell className="py-2.5 pr-4 text-right">
                        {changeable && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="text-destructive-text hover:text-destructive-text"
                            disabled={remove.isPending}
                            onClick={() =>
                              remove.mutate([m.userId], {
                                onSuccess: () => toast.success(`Removed ${m.name}`),
                              })
                            }
                          >
                            Remove
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Panel>
      </div>
    </SettingsFrame>
  );
}
