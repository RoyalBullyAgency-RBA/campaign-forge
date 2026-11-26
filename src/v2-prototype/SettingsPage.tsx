// PROTOTYPE, throwaway. Global settings in tabs: Account, People (owner/admin), API keys (owner/admin, own page).
import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, Copy, KeyRound, Link2, Lock, ShieldCheck, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { cn } from "@/lib/utils";
import type { ApiKeyName, Role } from "./data";
import { Shell } from "./Shell";
import { canManage, useStore } from "./store";

const ROLES: Role[] = ["Owner", "Admin", "Member"];

export function SettingsPage() {
  const { tab = "account" } = useParams();
  const { viewAs } = useStore();
  const navigate = useNavigate();
  const manage = canManage(viewAs);
  const tabs = [
    { key: "account", label: "Account", to: "/v2/settings" },
    ...(manage
      ? [
          { key: "people", label: "People", to: "/v2/settings/people" },
          { key: "api-keys", label: "API keys", to: "/v2/settings/api-keys" },
        ]
      : []),
  ];
  const blocked = !manage && tab !== "account";

  return (
    <Shell title="Settings" subtitle="Your account, the team and the agency's API keys">
      <div className="mb-6 inline-flex rounded-lg bg-secondary p-1">
        {tabs.map((t) => (
          <button
            key={t.key}
            onClick={() => navigate(t.to)}
            className={cn(
              "rounded-md px-3 py-1.5 text-sm font-medium",
              tab === t.key ? "bg-background text-foreground shadow" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      {blocked ? (
        <div className="max-w-md rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">
          <Lock className="mb-2 h-5 w-5" />
          Only owners and admins can open this page.
        </div>
      ) : tab === "people" ? (
        <PeopleTab />
      ) : tab === "api-keys" ? (
        <ApiKeysTab />
      ) : (
        <AccountTab />
      )}
    </Shell>
  );
}

function Section({ title, blurb, children }: { title: string; blurb?: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5">
      <h2 className="text-sm font-semibold">{title}</h2>
      {blurb && <p className="mt-0.5 text-sm text-muted-foreground">{blurb}</p>}
      <div className="mt-4">{children}</div>
    </div>
  );
}

function AccountTab() {
  const { members, saveAccount } = useStore();
  const you = members.find((m) => m.you)!;
  const [name, setName] = useState(you.name);
  const [email, setEmail] = useState(you.email);
  const [pw, setPw] = useState({ current: "", next: "" });

  return (
    <div className="max-w-xl space-y-4">
      <Section title="Profile">
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Name</Label>
            <Input value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Email</Label>
            <Input value={email} onChange={(e) => setEmail(e.target.value)} />
            <p className="text-xs text-muted-foreground">Changing it sends a confirmation to the new address.</p>
          </div>
          <Button
            size="sm"
            onClick={() => {
              saveAccount("name and email");
              toast.success("Saved (in this tab only)");
            }}
          >
            Save
          </Button>
        </div>
      </Section>
      <Section title="Password">
        <div className="space-y-3">
          <Input type="password" placeholder="Current password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} />
          <Input type="password" placeholder="New password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
          <Button
            size="sm"
            disabled={!pw.current || pw.next.length < 8}
            onClick={() => {
              saveAccount("password");
              setPw({ current: "", next: "" });
              toast.success("Password changed (mock)");
            }}
          >
            Change password
          </Button>
        </div>
      </Section>
    </div>
  );
}

function PeopleTab() {
  const { members, invites, viewAs, createInvite, revokeInvite, setRole, removeMember } = useStore();
  const [role, setInviteRole] = useState<Role>("Member");
  const [copied, setCopied] = useState<string | null>(null);
  // Only an owner can hand out or take away Owner.
  const assignable = viewAs === "Owner" ? ROLES : ROLES.filter((r) => r !== "Owner");

  const copy = async (id: string, link: string) => {
    await navigator.clipboard?.writeText(link).catch(() => {});
    setCopied(id);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <div className="max-w-3xl space-y-4">
      <Section title="Invite someone" blurb="Make a link and send it yourself. Nobody gets an email from the app.">
        <div className="flex flex-wrap items-center gap-2">
          <Select value={role} onValueChange={(v) => setInviteRole(v as Role)}>
            <SelectTrigger className="w-36">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {assignable.map((r) => (
                <SelectItem key={r} value={r}>
                  {r}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button
            size="sm"
            onClick={() => {
              const inv = createInvite(role);
              void copy(inv.id, inv.link);
            }}
          >
            <Link2 className="mr-1.5 h-4 w-4" /> Make invite link
          </Button>
        </div>
        {invites.length > 0 && (
          <div className="mt-4 space-y-2">
            {invites.map((i) => (
              <div key={i.id} className="flex items-center gap-2 rounded-lg border border-border bg-background px-3 py-2">
                <span className="rounded bg-secondary px-1.5 py-0.5 text-xs">{i.role}</span>
                <code className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{i.link}</code>
                <Button size="sm" variant="ghost" className="h-7" onClick={() => copy(i.id, i.link)}>
                  {copied === i.id ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                </Button>
                <Button size="sm" variant="ghost" className="h-7 text-destructive" onClick={() => revokeInvite(i.id)}>
                  Revoke
                </Button>
              </div>
            ))}
          </div>
        )}
      </Section>
      <Section title="Staff" blurb="Everyone here sees every client.">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead className="w-36">Role</TableHead>
              <TableHead className="w-12" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {members.map((m) => {
              const locked = m.you || (m.role === "Owner" && viewAs !== "Owner");
              return (
                <TableRow key={m.id}>
                  <TableCell className="font-medium">
                    {m.name}
                    {m.you && <span className="ml-1.5 text-xs text-muted-foreground">(you)</span>}
                  </TableCell>
                  <TableCell className="text-muted-foreground">{m.email}</TableCell>
                  <TableCell>
                    {locked ? (
                      <span className="text-sm">{m.role}</span>
                    ) : (
                      <Select value={m.role} onValueChange={(v) => setRole(m.id, v as Role)}>
                        <SelectTrigger className="h-8">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          {assignable.map((r) => (
                            <SelectItem key={r} value={r}>
                              {r}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  </TableCell>
                  <TableCell>
                    {!locked && (
                      <Button size="sm" variant="ghost" className="h-8 text-destructive" onClick={() => removeMember(m.id)} aria-label="Remove">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </Section>
    </div>
  );
}

const KEY_HELP: Record<ApiKeyName, string> = {
  Leonardo: "Images and video (Kling) for reels, later.",
  ElevenLabs: "Owner voices for reels, later.",
  Claude: "Scripts and prompts, later.",
};

function ApiKeysTab() {
  const { keys, saveKey, removeKey } = useStore();
  const [editing, setEditing] = useState<ApiKeyName | null>(null);
  const [value, setValue] = useState("");

  return (
    <div className="max-w-2xl space-y-4">
      <div className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-success" />
        Keys are kept on the server and used only there. Once saved, nobody can read a key back from the browser, not even an owner.
        You can only replace or remove it. One set for the whole agency.
      </div>
      {(Object.keys(keys) as ApiKeyName[]).map((name) => {
        const k = keys[name];
        return (
          <div key={name} className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-center gap-3">
              <KeyRound className="h-4 w-4 text-muted-foreground" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold">{name}</p>
                <p className="text-xs text-muted-foreground">{KEY_HELP[name]}</p>
              </div>
              {k.set ? (
                <span className="rounded-full bg-success/15 px-2 py-0.5 text-xs font-medium text-success">Set · {k.updatedAt}</span>
              ) : (
                <span className="rounded-full bg-secondary px-2 py-0.5 text-xs text-muted-foreground">Not set</span>
              )}
            </div>
            {editing === name ? (
              <form
                className="mt-4 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!value.trim()) return;
                  saveKey(name);
                  setEditing(null);
                  setValue("");
                }}
              >
                <Input type="password" autoFocus autoComplete="off" placeholder={`Paste the ${name} key`} value={value} onChange={(e) => setValue(e.target.value)} />
                <Button size="sm" type="submit" disabled={!value.trim()} className="h-10">
                  Save
                </Button>
                <Button size="sm" variant="ghost" type="button" className="h-10" onClick={() => setEditing(null)}>
                  Cancel
                </Button>
              </form>
            ) : (
              <div className="mt-4 flex items-center gap-2">
                {k.set && <code className="rounded bg-background px-2 py-1 text-xs text-muted-foreground">••••••••••••••••</code>}
                <Button size="sm" variant="secondary" onClick={() => setEditing(name)}>
                  {k.set ? "Replace" : "Add key"}
                </Button>
                {k.set && (
                  <Button size="sm" variant="ghost" className="text-destructive" onClick={() => removeKey(name)}>
                    Remove
                  </Button>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
