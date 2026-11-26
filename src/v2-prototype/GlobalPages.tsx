// PROTOTYPE, throwaway. Global pages: Dashboard (all clients at a glance) and Clients (the list).
import { useState } from "react";
import { Link } from "react-router-dom";
import { AlertTriangle, Building2, CircleHelp, Mic, Plus, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { completeness, unsureFacts, type Client } from "./data";
import { ClientBadge, Shell } from "./Shell";
import { NewClientDialog } from "./NewClientDialog";
import { useStore } from "./store";

export function Meter({ pct, className = "" }: { pct: number; className?: string }) {
  const tone = pct >= 75 ? "bg-success" : pct >= 40 ? "bg-warning" : "bg-destructive";
  return (
    <div className={`h-1.5 w-full overflow-hidden rounded-full bg-secondary ${className}`}>
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  );
}

function Stat({ icon: Icon, label, value, hint }: { icon: typeof Users; label: string; value: string | number; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="flex items-center gap-2 text-xs font-medium text-muted-foreground">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <p className="mt-2 text-2xl font-semibold tabular-nums">{value}</p>
      {hint && <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

const voiceCount = (c: Client) => c.people.filter((p) => c.voiceIds[p.id]).length;

export function DashboardPage() {
  const { clients } = useStore();
  const [creating, setCreating] = useState(false);
  const rows = clients.map((c) => ({ c, comp: completeness(c), unsure: unsureFacts(c).length }));
  const avg = rows.length ? Math.round(rows.reduce((a, r) => a + r.comp.pct, 0) / rows.length) : 0;
  const unsure = rows.reduce((a, r) => a + r.unsure, 0);
  const people = clients.reduce((a, c) => a + c.people.length, 0);
  const voices = clients.reduce((a, c) => a + voiceCount(c), 0);
  const needs = [...rows].sort((a, b) => a.comp.pct - b.comp.pct).slice(0, 3);

  return (
    <Shell
      title="Dashboard"
      subtitle="Every client at a glance"
      actions={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> New client
        </Button>
      }
    >
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Stat icon={Building2} label="Clients" value={clients.length} />
        <Stat icon={CircleHelp} label="Details filled" value={`${avg}%`} hint="Average across clients" />
        <Stat icon={AlertTriangle} label="Facts marked not sure" value={unsure} hint="Need checking with the client" />
        <Stat icon={Mic} label="People with a voice ID" value={`${voices} / ${people}`} />
      </div>

      <div className="mt-8 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">Clients</h2>
          <div className="rounded-xl border border-border bg-card">
            {rows.length === 0 && <p className="p-6 text-sm text-muted-foreground">No clients yet.</p>}
            {rows.map(({ c, comp, unsure }) => (
              <Link
                key={c.id}
                to={`/v2/clients/${c.id}/overview`}
                className="flex items-center gap-4 border-b border-border px-4 py-3 last:border-0 hover:bg-accent/50"
              >
                <ClientBadge name={c.name} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">{c.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {c.people.length} {c.people.length === 1 ? "person" : "people"}
                    {unsure > 0 && <span className="text-warning"> · {unsure} not sure</span>}
                  </p>
                </div>
                <div className="w-40">
                  <div className="mb-1 flex justify-between text-xs text-muted-foreground">
                    <span>Details</span>
                    <span className="tabular-nums">{comp.pct}%</span>
                  </div>
                  <Meter pct={comp.pct} />
                </div>
              </Link>
            ))}
          </div>
        </div>
        <div>
          <h2 className="mb-3 text-sm font-semibold">Needs the most work</h2>
          <div className="space-y-3">
            {needs.map(({ c, comp }) => (
              <div key={c.id} className="rounded-xl border border-border bg-card p-4">
                <div className="flex items-center justify-between">
                  <p className="text-sm font-medium">{c.name}</p>
                  <span className="text-xs tabular-nums text-muted-foreground">{comp.missing.length} missing</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">
                  {comp.missing.slice(0, 4).map((m) => m.field).join(", ")}
                  {comp.missing.length > 4 ? "…" : ""}
                </p>
                <Link to={`/v2/clients/${c.id}/details`} className="mt-2 inline-block text-xs font-medium underline-offset-4 hover:underline">
                  Fill in details →
                </Link>
              </div>
            ))}
          </div>
        </div>
      </div>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </Shell>
  );
}

export function ClientsPage() {
  const { clients } = useStore();
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);
  const shown = clients.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));

  return (
    <Shell
      title="Clients"
      subtitle={`${clients.length} ${clients.length === 1 ? "client" : "clients"}`}
      actions={
        <Button size="sm" onClick={() => setCreating(true)}>
          <Plus className="mr-1.5 h-4 w-4" /> New client
        </Button>
      }
    >
      <Input placeholder="Search clients…" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-xs" />
      <div className="rounded-xl border border-border bg-card">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead className="w-48">Details filled</TableHead>
              <TableHead>Not sure</TableHead>
              <TableHead>People</TableHead>
              <TableHead>Added</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {shown.map((c) => {
              const comp = completeness(c);
              const u = unsureFacts(c).length;
              return (
                <TableRow key={c.id}>
                  <TableCell>
                    <Link to={`/v2/clients/${c.id}/overview`} className="flex items-center gap-2.5 font-medium hover:underline">
                      <ClientBadge name={c.name} size="sm" /> {c.name}
                    </Link>
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <Meter pct={comp.pct} />
                      <span className="w-9 text-right text-xs tabular-nums text-muted-foreground">{comp.pct}%</span>
                    </div>
                  </TableCell>
                  <TableCell className={u ? "text-warning" : "text-muted-foreground"}>{u || "–"}</TableCell>
                  <TableCell className="text-muted-foreground">{c.people.length}</TableCell>
                  <TableCell className="text-muted-foreground">{c.createdAt}</TableCell>
                </TableRow>
              );
            })}
            {shown.length === 0 && (
              <TableRow>
                <TableCell colSpan={5} className="py-8 text-center text-muted-foreground">
                  No client by that name.
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </div>
      <NewClientDialog open={creating} onOpenChange={setCreating} />
    </Shell>
  );
}
