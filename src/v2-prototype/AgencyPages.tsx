// PROTOTYPE, throwaway. Agency pages: Dashboard, Clients, and Settings (Account, Team).
import { useState } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { Check, CircleAlert, Copy, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { missingSentence, missingForReady, toCheckCount, type Client, type Role } from "./data";
import { ClientBadge, NewClientDialog } from "./Shell";
import { canManage, useStore } from "./store";
import { Hint, PageHeader, Panel, SectionLayout, shortDate, timeAgo } from "./ui";

const profileOf = (c: Client) => `/v2/clients/${c.id}/profile/business`;

function ReadyCell({ c }: { c: Client }) {
  const missing = missingForReady(c);
  return missing.length === 0 ? (
    <span className="inline-flex items-center gap-1.5 text-success">
      <Check className="h-4 w-4" aria-hidden /> Ready
    </span>
  ) : (
    <span>{missingSentence(missing)}</span>
  );
}

function ToCheck({ n }: { n: number }) {
  return n ? (
    <span className="inline-flex items-center gap-1 font-medium text-warning">
      <CircleAlert className="h-4 w-4" aria-hidden />
      <span className="cf2-tnum">{n}</span>
    </span>
  ) : (
    <span className="text-muted-foreground">None</span>
  );
}

// ---- Dashboard: quiet. What isn't ready, what to check, what changed. ----

export function DashboardPage() {
  const { clients } = useStore();
  const notReady = clients.filter((c) => missingForReady(c).length > 0);
  const checks = clients.map((c) => ({ c, n: toCheckCount(c) })).filter((x) => x.n > 0);
  const recent = [...clients].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 5);

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={
          notReady.length === 0
            ? `All ${clients.length} clients are ready for content.`
            : `${clients.length - notReady.length} of ${clients.length} clients are ready for content.`
        }
      />
      <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
        <div className="space-y-6">
          <Panel title="Not ready yet" description="A client is ready once it has the name in content and a phone number.">
            {notReady.length === 0 ? (
              <Hint>Every client has both.</Hint>
            ) : (
              <ul className="-my-2 divide-y">
                {notReady.map((c) => (
                  <li key={c.id} className="flex items-center gap-3 py-3">
                    <ClientBadge c={c} size={32} />
                    <div className="min-w-0 flex-1">
                      <Link to={profileOf(c)} className="font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                        {c.name}
                      </Link>
                      <p className="text-sm text-muted-foreground">{missingSentence(missingForReady(c))}</p>
                    </div>
                    <Button asChild variant="outline" size="sm">
                      <Link to={`${profileOf(c)}?edit=1`}>Add details</Link>
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
          <Panel title="Recently edited">
            <ul className="-my-2 divide-y">
              {recent.map((c) => (
                <li key={c.id} className="flex items-center gap-3 py-3">
                  <ClientBadge c={c} />
                  <Link to={profileOf(c)} className="min-w-0 flex-1 truncate font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    {c.name}
                  </Link>
                  <span className="shrink-0 text-sm text-muted-foreground">
                    {timeAgo(c.updatedAt)} by {c.updatedBy}
                  </span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <Panel title="Facts to check" description="Entries someone marked not sure.">
          {checks.length === 0 ? (
            <Hint>Nothing is marked not sure.</Hint>
          ) : (
            <ul className="-my-2 divide-y">
              {checks.map(({ c, n }) => (
                <li key={c.id} className="flex items-center justify-between gap-3 py-3">
                  <Link to={profileOf(c)} className="font-medium outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
                    {c.name}
                  </Link>
                  <span className="inline-flex items-center gap-1 text-sm font-medium text-warning">
                    <CircleAlert className="h-4 w-4" aria-hidden />
                    {n} to check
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
  const { clients } = useStore();
  const [creating, setCreating] = useState(false);
  const navigate = useNavigate();
  const sorted = [...clients].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <PageHeader
        title="Clients"
        description={`${clients.length} client${clients.length === 1 ? "" : "s"}.`}
        actions={
          <Button onClick={() => setCreating(true)}>
            <Plus aria-hidden /> New client
          </Button>
        }
      />
      <div className="overflow-hidden rounded-[10px] border bg-card">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="pl-5">Client</TableHead>
              <TableHead>Ready</TableHead>
              <TableHead>To check</TableHead>
              <TableHead>Added</TableHead>
              <TableHead className="pr-5">Last edited</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {sorted.map((c) => (
              <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(profileOf(c))}>
                <TableCell className="py-3.5 pl-5">
                  <Link to={profileOf(c)} className="flex items-center gap-3 font-semibold outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring" onClick={(e) => e.stopPropagation()}>
                    <ClientBadge c={c} />
                    {c.name}
                  </Link>
                </TableCell>
                <TableCell>
                  <ReadyCell c={c} />
                </TableCell>
                <TableCell>
                  <ToCheck n={toCheckCount(c)} />
                </TableCell>
                <TableCell className="whitespace-nowrap text-muted-foreground">{shortDate(c.createdAt)}</TableCell>
                <TableCell className="whitespace-nowrap pr-5 text-muted-foreground">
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

export function SettingsPage() {
  const { tab } = useParams();
  const { viewAs } = useStore();
  const showTeam = canManage(viewAs);
  if (!tab || (tab === "team" && !showTeam) || !["account", "team"].includes(tab)) return <Navigate to="/v2/settings/account" replace />;

  const items = [
    { key: "account", label: "Account", to: "/v2/settings/account" },
    ...(showTeam ? [{ key: "team", label: "Team", to: "/v2/settings/team" }] : []),
  ];
  return (
    <>
      <PageHeader title="Settings" description="Your account and who's on the team." />
      <SectionLayout items={items}>{tab === "team" ? <TeamSection /> : <AccountSection />}</SectionLayout>
    </>
  );
}

function AccountSection() {
  const { members, saveAccount, log } = useStore();
  const me = members.find((m) => m.you)!;
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(me.email);
  const [pw, setPw] = useState({ current: "", next: "" });
  const dirty = name !== me.name || email !== me.email;
  return (
    <div className="space-y-6">
      <Panel
        title="Account"
        description="How you appear to the team, and where sign-in links go."
        footer={
          <Button
            disabled={!dirty || !name.trim()}
            onClick={() => {
              saveAccount(name.trim(), email.trim());
              toast.success("Account saved");
            }}
          >
            Save account
          </Button>
        }
      >
        <div className="grid max-w-lg gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="acc-name">Name</Label>
            <Input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="acc-email">Email</Label>
            <Input id="acc-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
            <Hint>If you change it, we send a confirmation link to the new address first.</Hint>
          </div>
        </div>
      </Panel>
      <Panel
        title="Password"
        footer={
          <Button
            disabled={!pw.current || pw.next.length < 8}
            onClick={() => {
              setPw({ current: "", next: "" });
              log("Would change your password.");
              toast.success("Password changed");
            }}
          >
            Change password
          </Button>
        }
      >
        <div className="grid max-w-lg gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="pw-current">Current password</Label>
            <Input id="pw-current" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="pw-next">New password</Label>
            <Input id="pw-next" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <Hint>At least 8 characters.</Hint>
          </div>
        </div>
      </Panel>
    </div>
  );
}

const ROLES: Role[] = ["Owner", "Admin", "Member"];
const ROLE_HINT: Record<Role, string> = {
  Owner: "Everything, including other owners.",
  Admin: "Everything except changing owners.",
  Member: "Clients only. Can't see Team.",
};

function TeamSection() {
  const { members, invites, createInvite, revokeInvite, setRole, removeMember, viewAs } = useStore();
  const [role, setInviteRole] = useState<Role>("Member");
  const isOwner = viewAs === "Owner";
  const copy = (link: string) => {
    void navigator.clipboard?.writeText(link).catch(() => undefined);
    toast.success("Invite link copied");
  };

  return (
    <div className="space-y-6">
      <Panel title="Invite links" description="Anyone with a link can join with its role until you revoke it. Send it yourself; no email goes out.">
        <div className="flex flex-wrap items-end gap-3">
          <div className="grid gap-1.5">
            <Label htmlFor="invite-role">Role</Label>
            <Select value={role} onValueChange={(v) => setInviteRole(v as Role)}>
              <SelectTrigger id="invite-role" className="w-40">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {ROLES.filter((r) => isOwner || r !== "Owner").map((r) => (
                  <SelectItem key={r} value={r}>
                    {r}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <Button onClick={() => copy(createInvite(role).link)}>Create and copy link</Button>
          <Hint className="pb-2.5">{ROLE_HINT[role]}</Hint>
        </div>
        {invites.length > 0 && (
          <ul className="mt-5 divide-y rounded-md border">
            {invites.map((i) => (
              <li key={i.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
                <span className="w-20 text-sm font-medium">{i.role}</span>
                <code className="min-w-0 flex-1 truncate text-sm text-muted-foreground">{i.link}</code>
                <Button variant="ghost" size="sm" onClick={() => copy(i.link)}>
                  <Copy aria-hidden /> Copy
                </Button>
                <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive" onClick={() => revokeInvite(i.id)}>
                  Revoke
                </Button>
              </li>
            ))}
          </ul>
        )}
      </Panel>
      <Panel title="Teammates" description={`${members.length} people can sign in.`}>
        <div className="-mx-6 -my-5">
          <Table>
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-6">Name</TableHead>
                <TableHead>Role</TableHead>
                <TableHead>Joined</TableHead>
                <TableHead className="pr-6 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {members.map((m) => {
                const locked = m.you || (m.role === "Owner" && !isOwner);
                return (
                  <TableRow key={m.id} className="hover:bg-transparent">
                    <TableCell className="py-3 pl-6">
                      <p className="font-medium">
                        {m.name}
                        {m.you && <span className="font-normal text-muted-foreground"> (you)</span>}
                      </p>
                      <p className="text-sm text-muted-foreground">{m.email}</p>
                    </TableCell>
                    <TableCell>
                      {locked ? (
                        <span className="px-3">{m.role}</span>
                      ) : (
                        <Select value={m.role} onValueChange={(v) => setRole(m.id, v as Role)}>
                          <SelectTrigger className="w-36" aria-label={`Role for ${m.name}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {ROLES.filter((r) => isOwner || r !== "Owner").map((r) => (
                              <SelectItem key={r} value={r}>
                                {r}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      )}
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">{shortDate(m.joinedAt)}</TableCell>
                    <TableCell className="pr-6 text-right">
                      {!locked && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="text-destructive hover:text-destructive"
                          onClick={() => {
                            removeMember(m.id);
                            toast.success(`Removed ${m.name}`);
                          }}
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
        </div>
      </Panel>
    </div>
  );
}
