// PROTOTYPE, throwaway. Client pages: Overview (filled vs missing), Details (facts by category), Settings (voice IDs, delete).
import { useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams } from "react-router-dom";
import { AlertTriangle, CheckCircle2, Circle, Lock, Mic, Pencil, Plus, Trash2, UserRound, X } from "lucide-react";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { CATEGORIES, completeness, newId, unsureFacts, type CategoryDef, type Client, type Entry, type Person } from "./data";
import { EntriesEditor, EntriesView, UnsureNote } from "./entries";
import { Meter } from "./GlobalPages";
import { Shell } from "./Shell";
import { useStore } from "./store";

function useClient(): Client | undefined {
  const { clientId } = useParams();
  return useStore().clients.find((c) => c.id === clientId);
}

function Gone() {
  return <Navigate to="/v2/clients" replace />;
}

export function OverviewPage() {
  const c = useClient();
  if (!c) return <Gone />;
  const comp = completeness(c);
  const unsure = unsureFacts(c);
  const voices = c.people.filter((p) => c.voiceIds[p.id]).length;

  return (
    <Shell title={c.name} subtitle="What's filled and what's missing">
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <div className="rounded-xl border border-border bg-card p-5">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-xs font-medium text-muted-foreground">Details filled</p>
                <p className="mt-1 text-3xl font-semibold tabular-nums">{comp.pct}%</p>
              </div>
              <p className="text-sm text-muted-foreground">
                {comp.filled} of {comp.total} fields
              </p>
            </div>
            <Meter pct={comp.pct} className="mt-3 h-2" />
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {comp.perCategory.map((cat) => (
                <Link
                  key={cat.key}
                  to={`/v2/clients/${c.id}/details#${cat.key}`}
                  className="flex items-center gap-3 rounded-lg border border-border bg-background px-3 py-2.5 hover:bg-accent/50"
                >
                  {cat.filled === cat.total ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
                  ) : (
                    <Circle className={cn("h-4 w-4 shrink-0", cat.filled ? "text-warning" : "text-muted-foreground")} />
                  )}
                  <span className="flex-1 text-sm">{cat.title}</span>
                  <span className="text-xs tabular-nums text-muted-foreground">
                    {cat.filled}/{cat.total}
                  </span>
                </Link>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">Missing</h2>
            {comp.missing.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Nothing missing.</p>
            ) : (
              <div className="mt-3 flex flex-wrap gap-1.5">
                {comp.missing.map((m) => (
                  <span key={m.category + m.field} className="rounded-md bg-secondary px-2 py-1 text-xs text-secondary-foreground">
                    <span className="text-muted-foreground">{m.category} · </span>
                    {m.field}
                  </span>
                ))}
              </div>
            )}
            <Button asChild size="sm" className="mt-4">
              <Link to={`/v2/clients/${c.id}/details`}>Fill in details</Link>
            </Button>
          </div>
        </div>

        <div className="space-y-6">
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-sm font-semibold">
              <AlertTriangle className="h-4 w-4 text-warning" /> Not sure ({unsure.length})
            </h2>
            {unsure.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Every fact is confirmed.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {unsure.map((u, i) => (
                  <li key={i} className="text-sm">
                    <p className="text-xs text-muted-foreground">{u.where}</p>
                    <p>{u.value}</p>
                    <UnsureNote entry={u} />
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="rounded-xl border border-border bg-card p-5">
            <h2 className="text-sm font-semibold">People</h2>
            {c.people.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No one added yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {c.people.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-sm">
                    <UserRound className="h-4 w-4 text-muted-foreground" />
                    <span className="flex-1">
                      {p.name} <span className="text-muted-foreground">· {p.role}</span>
                    </span>
                    {c.voiceIds[p.id] ? <Mic className="h-3.5 w-3.5 text-success" aria-label="Has a voice ID" /> : null}
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted-foreground">
              {voices} of {c.people.length} with an ElevenLabs voice ID ·{" "}
              <Link to={`/v2/clients/${c.id}/settings`} className="underline-offset-4 hover:underline">
                Settings
              </Link>
            </p>
          </div>
        </div>
      </div>
    </Shell>
  );
}

function Card({ id, title, blurb, badge, editing, locked, onEdit, children, footer }: {
  id: string; title: string; blurb: string; badge?: ReactNode; editing: boolean; locked: boolean; onEdit: () => void; children: ReactNode; footer?: ReactNode;
}) {
  return (
    <section id={id} className={cn("scroll-mt-6 rounded-xl border bg-card", editing ? "border-primary/40 ring-1 ring-primary/20" : "border-border")}>
      <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
        <div>
          <h2 className="flex items-center gap-2 text-sm font-semibold">
            {title} {badge}
          </h2>
          <p className="text-xs text-muted-foreground">{blurb}</p>
        </div>
        {!editing && (
          <Button size="sm" variant="ghost" onClick={onEdit} disabled={locked} title={locked ? "Save or cancel the category you're editing first" : undefined}>
            <Pencil className="mr-1.5 h-3.5 w-3.5" /> Edit
          </Button>
        )}
      </div>
      <div className="px-5 py-4">{children}</div>
      {footer}
    </section>
  );
}

function EditFooter({ onCancel, onSave }: { onCancel: () => void; onSave: () => void }) {
  return (
    <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
      <Button size="sm" variant="ghost" onClick={onCancel}>
        Cancel
      </Button>
      <Button size="sm" onClick={onSave}>
        Save
      </Button>
    </div>
  );
}

const clean = (list: Entry[]) => list.filter((e) => e.value.trim()).map((e) => ({ ...e, value: e.value.trim() }));

function CategoryCard({ c, def, editing, locked, onEdit, onDone }: { c: Client; def: CategoryDef; editing: boolean; locked: boolean; onEdit: () => void; onDone: () => void }) {
  const { saveCategory } = useStore();
  const [draft, setDraft] = useState<Record<string, Entry[]>>({});
  const values = c.facts[def.key];
  const priv = def.key === "private";

  return (
    <Card
      id={def.key}
      title={def.title}
      blurb={def.blurb}
      badge={priv ? <span className="flex items-center gap-1 rounded bg-secondary px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"><Lock className="h-3 w-3" /> Never shown in content</span> : undefined}
      editing={editing}
      locked={locked}
      onEdit={() => {
        setDraft(structuredClone(values));
        onEdit();
      }}
      footer={
        editing ? (
          <EditFooter
            onCancel={onDone}
            onSave={() => {
              const next = Object.fromEntries(Object.entries(draft).map(([k, v]) => [k, clean(v)]));
              saveCategory(c.id, def.key, def.title, next);
              onDone();
            }}
          />
        ) : undefined
      }
    >
      <dl className="space-y-4">
        {def.fields.map((f) => (
          <div key={f.key} className="grid gap-1.5 sm:grid-cols-[9rem_1fr] sm:gap-4">
            <dt className="pt-0.5 text-xs font-medium text-muted-foreground">
              {f.label}
              {!f.single && <span className="block text-[10px] font-normal opacity-70">one or more</span>}
            </dt>
            <dd>
              {editing ? (
                <EntriesEditor field={f} entries={draft[f.key] ?? []} onChange={(next) => setDraft((d) => ({ ...d, [f.key]: next }))} />
              ) : (
                <EntriesView field={f} entries={values[f.key]} private={priv} />
              )}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

const blankPerson = (): Person => ({ id: newId("p"), name: "", role: "", sayIt: "", ipa: "", photos: [], recordings: [] });

function PeopleCard({ c, editing, locked, onEdit, onDone }: { c: Client; editing: boolean; locked: boolean; onEdit: () => void; onDone: () => void }) {
  const { savePeople } = useStore();
  const [draft, setDraft] = useState<Person[]>([]);
  const set = (id: string, patch: Partial<Person>) => setDraft((d) => d.map((p) => (p.id === id ? { ...p, ...patch } : p)));

  return (
    <Card
      id="people"
      title="People"
      blurb="Owner, staff and anyone who appears in content, with how to say their names."
      editing={editing}
      locked={locked}
      onEdit={() => {
        setDraft(structuredClone(c.people));
        onEdit();
      }}
      footer={
        editing ? (
          <EditFooter
            onCancel={onDone}
            onSave={() => {
              savePeople(
                c.id,
                draft.filter((p) => p.name.trim()).map((p) => ({ ...p, name: p.name.trim(), photos: clean(p.photos), recordings: clean(p.recordings) })),
              );
              onDone();
            }}
          />
        ) : undefined
      }
    >
      {!editing ? (
        c.people.length === 0 ? (
          <p className="text-sm italic text-muted-foreground/70">Missing</p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {c.people.map((p) => (
              <div key={p.id} className={cn("rounded-lg border bg-background p-3", p.unsure ? "border-warning/50" : "border-border")}>
                <p className="text-sm font-medium">
                  {p.name} <span className="font-normal text-muted-foreground">· {p.role || "no role"}</span>
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Say it: <span className="text-foreground">{p.sayIt || "–"}</span>
                  {p.ipa && <span className="ml-2 font-mono">{p.ipa}</span>}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {p.photos.length} photos · {p.recordings.length} voice recordings
                </p>
                <UnsureNote entry={p} />
              </div>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          {draft.map((p) => (
            <div key={p.id} className="space-y-3 rounded-lg border border-border bg-background p-3">
              <div className="flex justify-end">
                <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => setDraft((d) => d.filter((x) => x.id !== p.id))} aria-label="Remove person">
                  <X className="h-4 w-4" />
                </Button>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Name"><Input value={p.name} onChange={(e) => set(p.id, { name: e.target.value })} /></Field>
                <Field label="Role"><Input value={p.role} onChange={(e) => set(p.id, { role: e.target.value })} placeholder="Owner, technician…" /></Field>
                <Field label="How to say it"><Input value={p.sayIt} onChange={(e) => set(p.id, { sayIt: e.target.value })} placeholder="DAYL WIT-ay-ker" /></Field>
                <Field label="IPA (optional)"><Input value={p.ipa} onChange={(e) => set(p.id, { ipa: e.target.value })} className="font-mono" placeholder="/deɪl/" /></Field>
              </div>
              <Field label="Photos">
                <EntriesEditor field={{ key: "photos", label: "Photos", kind: "file", placeholder: "photo.jpg" }} entries={p.photos} onChange={(photos) => set(p.id, { photos })} />
              </Field>
              <Field label="Voice recordings">
                <EntriesEditor field={{ key: "recordings", label: "Recordings", kind: "audio", placeholder: "voice.mp3" }} entries={p.recordings} onChange={(recordings) => set(p.id, { recordings })} />
              </Field>
              <div>
                <Button size="sm" variant={p.unsure ? "secondary" : "ghost"} className={cn("h-8", p.unsure && "text-warning")} onClick={() => set(p.id, { unsure: p.unsure ? undefined : { note: "", source: "" } })}>
                  <AlertTriangle className="mr-1 h-3.5 w-3.5" /> Not sure about this person
                </Button>
                {p.unsure && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <Input value={p.unsure.note} onChange={(e) => set(p.id, { unsure: { ...p.unsure!, note: e.target.value } })} placeholder="Why not sure?" className="h-8 flex-[2] text-xs" />
                    <Input value={p.unsure.source} onChange={(e) => set(p.id, { unsure: { ...p.unsure!, source: e.target.value } })} placeholder="Source" className="h-8 flex-1 text-xs" />
                  </div>
                )}
              </div>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setDraft((d) => [...d, blankPerson()])}>
            <Plus className="mr-1 h-3.5 w-3.5" /> Add person
          </Button>
        </div>
      )}
    </Card>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs text-muted-foreground">{label}</Label>
      {children}
    </div>
  );
}

export function DetailsPage() {
  const c = useClient();
  const [editing, setEditing] = useState<string | null>(null);
  if (!c) return <Gone />;
  const comp = completeness(c);

  return (
    <Shell title={c.name} subtitle={`Facts about the business only · ${comp.pct}% filled · edit one category at a time`}>
      <div className="max-w-4xl space-y-5">
        {CATEGORIES.map((def) => (
          <CategoryCard
            key={def.key}
            c={c}
            def={def}
            editing={editing === def.key}
            locked={editing !== null && editing !== def.key}
            onEdit={() => setEditing(def.key)}
            onDone={() => setEditing(null)}
          />
        ))}
        <PeopleCard c={c} editing={editing === "people"} locked={editing !== null && editing !== "people"} onEdit={() => setEditing("people")} onDone={() => setEditing(null)} />
      </div>
    </Shell>
  );
}

export function ClientSettingsPage() {
  const c = useClient();
  const { setVoiceId, renameClient, deleteClient } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState(c?.name ?? "");
  const [voices, setVoices] = useState<Record<string, string>>(c?.voiceIds ?? {});
  const [confirming, setConfirming] = useState(false);
  if (!c) return <Gone />;

  return (
    <Shell title={c.name} subtitle="How this client connects to tools">
      <div className="max-w-2xl space-y-5">
        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">ElevenLabs voices</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            The voice itself stays in ElevenLabs. Paste each person's voice ID; their recordings are kept in Details in case you need to clone again.
          </p>
          {c.people.length === 0 ? (
            <p className="mt-4 text-sm text-muted-foreground">
              Add people in{" "}
              <Link to={`/v2/clients/${c.id}/details#people`} className="underline underline-offset-4">
                Details
              </Link>{" "}
              first.
            </p>
          ) : (
            <div className="mt-4 space-y-3">
              {c.people.map((p) => (
                <div key={p.id} className="flex flex-wrap items-center gap-2">
                  <span className="w-40 truncate text-sm">
                    {p.name} <span className="text-muted-foreground">· {p.role}</span>
                  </span>
                  <Input value={voices[p.id] ?? ""} onChange={(e) => setVoices((v) => ({ ...v, [p.id]: e.target.value }))} placeholder="Voice ID" className="h-9 flex-1 font-mono text-xs" />
                  <Button size="sm" variant="secondary" disabled={(voices[p.id] ?? "") === (c.voiceIds[p.id] ?? "")} onClick={() => setVoiceId(c.id, p.id, (voices[p.id] ?? "").trim())}>
                    Save
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-xl border border-border bg-card p-5">
          <h2 className="text-sm font-semibold">Name</h2>
          <div className="mt-3 flex gap-2">
            <Input value={name} onChange={(e) => setName(e.target.value)} />
            <Button size="sm" variant="secondary" className="h-10" disabled={!name.trim() || name.trim() === c.name} onClick={() => renameClient(c.id, name.trim())}>
              Rename
            </Button>
          </div>
        </section>

        <section className="rounded-xl border border-destructive/40 bg-card p-5">
          <h2 className="text-sm font-semibold text-destructive">Delete client</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">Removes every fact, person, photo and recording for {c.name}.</p>
          <Button size="sm" variant="destructive" className="mt-3" onClick={() => setConfirming(true)}>
            <Trash2 className="mr-1.5 h-4 w-4" /> Delete {c.name}
          </Button>
        </section>
      </div>

      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {c.name}?</AlertDialogTitle>
            <AlertDialogDescription>This removes all of its details, people, photos and recordings. It can't be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                deleteClient(c.id);
                navigate("/v2/clients");
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Shell>
  );
}
