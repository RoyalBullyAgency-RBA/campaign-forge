// PROTOTYPE, throwaway. A client's pages: the page header, Profile (Business, Brand, People, Reference objects) and Settings.
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Check, CircleAlert, FileImage, Pencil, Plus, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import {
  BRAND_FIELDS,
  BUSINESS_FIELDS,
  SECTIONS,
  missingForReady,
  missingSentence,
  newId,
  toCheckCount,
  type Client,
  type Entry,
  type FieldDef,
  type RefObject,
  type SectionKey,
} from "./data";
import { PeopleSection } from "./People";
import { canManage, useStore } from "./store";
import { ClientBadge } from "./Shell";
import { Badge, Card, Hint, PageHeader, Panel, PhotoEditor, PhotoTile, Section, SectionLayout, SettingRow, StatusHint, UnsureMark, isHex, normHex, shortDate, timeAgo } from "./ui";

export function useCurrentClient() {
  const { clientId } = useParams();
  return useStore().clients.find((c) => c.id === clientId);
}

// ---- One card in edit mode at a time, across the whole profile ----

type EditLock = { editing: string | null; start: (id: string) => void; stop: () => void };
const EditCtx = createContext<EditLock>({ editing: null, start: () => undefined, stop: () => undefined });
export const useEditLock = () => useContext(EditCtx);

export function EditButton({ id, label = "Edit" }: { id: string; label?: string }) {
  const { editing, start } = useEditLock();
  const blocked = editing !== null && editing !== id;
  return (
    <Button variant="outline" size="sm" onClick={() => start(id)} disabled={blocked} title={blocked ? "Save or cancel the card you're editing first" : undefined}>
      <Pencil aria-hidden /> {label}
    </Button>
  );
}

// ---- Header: a plain page header ----

function readyLabel(missing: string[]) {
  if (missing.length === 0) return "Ready";
  return `Needs ${missing.map((m) => (m === "phone" ? "a phone" : "a name in content")).join(" and ")}`;
}

export function ClientHeader({ c }: { c: Client }) {
  const missing = missingForReady(c);
  return (
    <PageHeader
      leading={<ClientBadge c={c} size="lg" />}
      title={
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="break-words">{c.name}</span>
          <Badge>
            {missing.length === 0 && <Check className="h-3 w-3" aria-hidden />}
            {readyLabel(missing)}
          </Badge>
        </span>
      }
      description={
        <>
          Added {shortDate(c.createdAt)} · Last edited {timeAgo(c.updatedAt)} by {c.updatedBy}
        </>
      }
      actions={
        missing.length > 0 && (
          <Button asChild variant="outline" size="sm" title={`${missingSentence(missing)} before it's ready.`}>
            <Link to={`/v2/clients/${c.id}/profile/business?edit=1`}>Add in Business</Link>
          </Button>
        )
      }
    />
  );
}

// ---- Profile ----

export function ProfilePage() {
  const c = useCurrentClient();
  const { section } = useParams();
  const [params, setParams] = useSearchParams();
  const editParam = params.get("edit") === "1";
  const [editing, setEditing] = useState<string | null>(editParam && section === "business" ? "business" : null);
  // Leaving a section drops its unsaved edit, like closing the card. "?edit=1" opens Business for editing.
  const seen = useRef({ section, editParam });
  useEffect(() => {
    if (seen.current.section !== section || (editParam && !seen.current.editParam)) setEditing(editParam && section === "business" ? "business" : null);
    seen.current = { section, editParam };
    if (editParam) setParams({}, { replace: true });
  }, [section, editParam, setParams]);
  if (!c) return <Navigate to="/v2/clients" replace />;
  if (!SECTIONS.some((s) => s.key === section)) return <Navigate to={`/v2/clients/${c.id}/profile/business`} replace />;

  const missing = missingForReady(c);
  const businessCheck = [...Object.values(c.business)].flat().filter((x) => x.unsure).length;
  const brandCheck = toCheckCount(c) - businessCheck;
  const items = SECTIONS.map((s) => ({
    key: s.key,
    label: s.title,
    to: `/v2/clients/${c.id}/profile/${s.key}`,
    hint: <StatusHint optional={s.optional} needed={s.key === "business" ? missing.length : 0} toCheck={s.key === "business" ? businessCheck : s.key === "brand" ? brandCheck : 0} />,
  }));

  return (
    <EditCtx.Provider value={{ editing, start: setEditing, stop: () => setEditing(null) }}>
      <ClientHeader c={c} />
      <SectionLayout items={items}>
        {section === "business" && <BusinessCard c={c} />}
        {section === "brand" && <BrandCard c={c} />}
        {section === "people" && <PeopleSection c={c} />}
        {section === "objects" && <ObjectsSection c={c} />}
      </SectionLayout>
    </EditCtx.Provider>
  );
}

// ---- Field values: read view and edit rows ----

function FieldRow({ def, children }: { def: FieldDef<string>; children: ReactNode }) {
  return (
    <SettingRow label={def.label} badge={def.required ? undefined : "optional"} description={def.description}>
      {children}
    </SettingRow>
  );
}

function FileSwatch({ entry }: { entry: Entry }) {
  return entry.previewUrl ? (
    <img src={entry.previewUrl} alt="" className="h-10 w-10 rounded-md border bg-muted object-contain" />
  ) : (
    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md border bg-muted">
      <FileImage className="h-4 w-4 text-muted-foreground" aria-hidden />
    </span>
  );
}

function ValueView({ def, entries }: { def: FieldDef<string>; entries: Entry[] }) {
  if (entries.length === 0) return def.required ? <p className="font-medium">Needed. Not added yet.</p> : <p className="text-muted-foreground">Not added</p>;
  const chips = def.key === "services" || def.key === "cities" || def.key === "offers";
  if (chips)
    return (
      <ul className="flex flex-wrap gap-1.5">
        {entries.map((x) => (
          <li key={x.id} className="inline-flex h-6 items-center gap-1 rounded-md border bg-muted/50 px-2 text-[0.8125rem]">
            {x.value}
            {x.unsure && <UnsureMark unsure={x.unsure} />}
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="space-y-2">
      {entries.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {def.kind === "color" && <span className="h-6 w-6 shrink-0 rounded-md border" style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }} aria-hidden />}
          {def.kind === "file" && <FileSwatch entry={x} />}
          <span className={cn(def.kind === "color" && "tabular-nums", def.key === "nameInContent" && "font-medium")}>
            {def.kind === "color" && isHex(x.value) ? normHex(x.value) : x.value}
          </span>
          {x.label && <span className="text-muted-foreground">{x.label}</span>}
          {x.unsure && <UnsureMark unsure={x.unsure} />}
        </li>
      ))}
    </ul>
  );
}

function EntryEditor({ def, entries, onChange }: { def: FieldDef<string>; entries: Entry[]; onChange: (e: Entry[]) => void }) {
  const fileInput = useRef<HTMLInputElement>(null);
  const shown = def.single && entries.length === 0 ? [{ id: `${def.key}-new`, value: "" }] : entries;
  const update = (id: string, patch: Partial<Entry>) => {
    const base = def.single && entries.length === 0 ? shown : entries;
    onChange(base.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  };
  const add = () => onChange([...entries, { id: newId("e"), value: "" }]);
  return (
    <div className="space-y-2">
      {shown.map((x, i) => (
        <div key={x.id} className={cn("rounded-md", x.unsure && "border border-warning/40 p-2")}>
          <div className="flex flex-wrap items-center gap-2">
            {def.kind === "color" && <span className="h-9 w-9 shrink-0 rounded-md border" style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }} aria-hidden />}
            {def.kind === "file" ? (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <FileSwatch entry={x} />
                <span className="truncate">{x.value}</span>
              </span>
            ) : (
              <Input
                value={x.value}
                onChange={(e) => update(x.id, { value: e.target.value })}
                placeholder={def.placeholder}
                aria-label={def.single ? def.label : `${def.label} ${i + 1}`}
                className={cn("h-9 min-w-[8rem] flex-1", def.kind === "color" && "max-w-[9rem] tabular-nums uppercase")}
              />
            )}
            {def.labelPlaceholder && (
              <Input value={x.label ?? ""} onChange={(e) => update(x.id, { label: e.target.value })} placeholder={def.labelPlaceholder} aria-label={`Label for ${x.value || def.label}`} className="h-9 w-32" />
            )}
            <Button
              type="button"
              variant="ghost"
              size={x.unsure ? "sm" : "icon"}
              aria-pressed={!!x.unsure}
              aria-label={x.unsure ? "Not sure. Click to clear" : "Mark not sure"}
              title={x.unsure ? "Clear not sure" : "Mark not sure"}
              className={cn(x.unsure ? "text-warning hover:text-warning" : "h-9 w-9 text-muted-foreground")}
              onClick={() => update(x.id, { unsure: x.unsure ? undefined : { note: "", source: "" } })}
            >
              <CircleAlert aria-hidden /> {x.unsure && "Not sure"}
            </Button>
            {!def.single && (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive" aria-label={`Remove ${x.value || "entry"}`} onClick={() => onChange(entries.filter((y) => y.id !== x.id))}>
                <X aria-hidden />
              </Button>
            )}
          </div>
          {x.unsure && (
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Input className="h-9" value={x.unsure.note} onChange={(e) => update(x.id, { unsure: { ...x.unsure!, note: e.target.value } })} placeholder="What's uncertain" aria-label="Not sure: note" />
              <Input className="h-9" value={x.unsure.source} onChange={(e) => update(x.id, { unsure: { ...x.unsure!, source: e.target.value } })} placeholder="Where it came from" aria-label="Not sure: source" />
            </div>
          )}
        </div>
      ))}
      {!def.single &&
        (def.kind === "file" ? (
          <>
            <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}>
              <Plus aria-hidden /> {def.addLabel}
            </Button>
            <input
              ref={fileInput}
              type="file"
              accept="image/*,.svg,.pdf"
              multiple
              className="sr-only"
              aria-label={def.addLabel}
              onChange={(ev) => {
                const files = Array.from(ev.target.files ?? []);
                onChange([...entries, ...files.map((f) => ({ id: newId("e"), value: f.name, previewUrl: f.type.startsWith("image/") ? URL.createObjectURL(f) : undefined }))]);
                ev.target.value = "";
              }}
            />
          </>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={add}>
            <Plus aria-hidden /> {def.addLabel}
          </Button>
        ))}
    </div>
  );
}

const clean = <K extends string>(r: Record<K, Entry[]>): Record<K, Entry[]> =>
  Object.fromEntries(Object.entries(r).map(([k, v]) => [k, (v as Entry[]).filter((x) => x.value.trim())])) as Record<K, Entry[]>;

function FieldsCard<K extends string>({
  id,
  title,
  description,
  defs,
  values,
  onSave,
}: {
  id: string;
  title: string;
  description: string;
  defs: FieldDef<K>[];
  values: Record<K, Entry[]>;
  onSave: (v: Record<K, Entry[]>) => void;
}) {
  const { editing } = useEditLock();
  if (editing === id) return <FieldsEditor title={title} description={description} defs={defs} values={values} onSave={onSave} />;
  return (
    <Panel title={title} description={description} actions={<EditButton id={id} />}>
      {defs.map((d) => (
        <FieldRow key={d.key} def={d}>
          <ValueView def={d} entries={values[d.key]} />
        </FieldRow>
      ))}
    </Panel>
  );
}

// Mounted only while editing, so the draft always starts from what's saved.
function FieldsEditor<K extends string>({
  title,
  description,
  defs,
  values,
  onSave,
}: {
  title: string;
  description: string;
  defs: FieldDef<K>[];
  values: Record<K, Entry[]>;
  onSave: (v: Record<K, Entry[]>) => void;
}) {
  const { stop } = useEditLock();
  const [draft, setDraft] = useState(() => structuredClone(values));
  return (
    <Panel
      title={title}
      description={description}
      editing
      footer={
        <>
          <Button variant="ghost" size="sm" onClick={stop}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={() => {
              onSave(clean(draft));
              stop();
              toast.success(`${title} saved`);
            }}
          >
            Save {title.toLowerCase()}
          </Button>
        </>
      }
    >
      {defs.map((d) => (
        <FieldRow key={d.key} def={d}>
          <EntryEditor def={d} entries={draft[d.key]} onChange={(v) => setDraft({ ...draft, [d.key]: v })} />
        </FieldRow>
      ))}
    </Panel>
  );
}

function BusinessCard({ c }: { c: Client }) {
  const { saveBusiness } = useStore();
  return (
    <FieldsCard
      id="business"
      title="Business"
      description="Only the name in content and one phone are required. The rest is there when it helps."
      defs={BUSINESS_FIELDS}
      values={c.business}
      onSave={(v) => saveBusiness(c.id, v)}
    />
  );
}

function BrandCard({ c }: { c: Client }) {
  const { saveBrand } = useStore();
  return <FieldsCard id="brand" title="Brand" description="Files and colors the team can reach for. Nothing here is required." defs={BRAND_FIELDS} values={c.brand} onSave={(v) => saveBrand(c.id, v)} />;
}

// ---- Reference objects ----

function ObjectsSection({ c }: { c: Client }) {
  const { editing, start } = useEditLock();
  const [fresh, setFresh] = useState<RefObject | null>(null);
  const objects = fresh ? [...c.objects, fresh] : c.objects;
  return (
    <div>
      <Panel
        title="Reference objects"
        description="Things AI gets wrong without a photo, like a roof cricket. Add a few photos of the same thing from different angles."
        actions={
          <Button
            variant="outline"
            size="sm"
            disabled={editing !== null}
            onClick={() => {
              const o = { id: newId("o"), name: "", photos: [] };
              setFresh(o);
              start(o.id);
            }}
          >
            <Plus aria-hidden /> Add object
          </Button>
        }
      >
        {objects.length === 0 ? (
          <Hint className="px-4 py-3">No reference objects. This is optional.</Hint>
        ) : (
          <div className="divide-y">
            {objects.map((o) => (
              <ObjectRow key={o.id} c={c} o={o} isNew={o.id === fresh?.id} onDone={() => setFresh(null)} />
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}

function ObjectRow({ c, o, isNew, onDone }: { c: Client; o: RefObject; isNew: boolean; onDone: () => void }) {
  const { editing } = useEditLock();
  if (editing === o.id) return <ObjectEditor c={c} o={o} isNew={isNew} onDone={onDone} />;
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-3">
      <div className="w-48 shrink-0">
        <p className="text-sm font-medium leading-6">{o.name}</p>
        <Hint>
          {o.photos.length} photo{o.photos.length === 1 ? "" : "s"}
        </Hint>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {o.photos.length === 0 ? <Hint>No photos yet.</Hint> : o.photos.map((p) => <PhotoTile key={p.id} name={p.name} previewUrl={p.previewUrl} size="sm" />)}
      </div>
      <EditButton id={o.id} />
    </div>
  );
}

function ObjectEditor({ c, o, isNew, onDone }: { c: Client; o: RefObject; isNew: boolean; onDone: () => void }) {
  const { stop } = useEditLock();
  const { saveObject, removeObject, log } = useStore();
  const [draft, setDraft] = useState(() => structuredClone(o));
  const [confirm, setConfirm] = useState(false);

  const cancel = () => {
    stop();
    if (isNew) onDone();
  };

  return (
      <div className="bg-muted/30 p-4">
        <div className="grid max-w-sm gap-1.5">
          <Label htmlFor={`obj-${o.id}`}>Name</Label>
          <Input id={`obj-${o.id}`} className="h-9" autoFocus value={draft.name} placeholder="Roof cricket" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </div>
        <p className="mb-2 mt-4 text-sm font-medium">Photos</p>
        <PhotoEditor photos={draft.photos} onChange={(photos) => setDraft({ ...draft, photos })} label={`Add photos of ${draft.name || "this object"}`} />
        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isNew && (
            <Button variant="ghost" size="sm" className="mr-auto text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
              <Trash2 aria-hidden /> Delete object
            </Button>
          )}
          <Button variant="ghost" size="sm" className={cn(isNew && "ml-auto")} onClick={cancel}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!draft.name.trim()}
            onClick={() => {
              saveObject(c.id, { ...draft, name: draft.name.trim() });
              log(`Would save reference object "${draft.name.trim()}" with ${draft.photos.length} photo${draft.photos.length === 1 ? "" : "s"}.`);
              stop();
              onDone();
            }}
          >
            {isNew ? "Add object" : "Save object"}
          </Button>
        </div>
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {o.name}?</AlertDialogTitle>
              <AlertDialogDescription>This removes the object and its {o.photos.length} photos from this client.</AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => {
                  removeObject(c.id, o.id);
                  stop();
                }}
              >
                Delete object
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
}

// ---- Client Settings ----

export function ClientSettingsPage() {
  const c = useCurrentClient();
  const { renameClient, deleteClient, viewAs } = useStore();
  const [name, setName] = useState(c?.name ?? "");
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();
  if (!c) return <Navigate to="/v2/clients" replace />;
  const linkedVoices = new Set(c.people.map((p) => p.voiceId).filter(Boolean)).size;
  const photoCount = c.people.reduce((a, p) => a + p.photos.length, 0) + c.objects.reduce((a, o) => a + o.photos.length, 0);
  const allowed = canManage(viewAs);

  return (
    <>
      <ClientHeader c={c} />
      <div className="max-w-[52rem] space-y-8">
        <Panel
          title="General"
          footer={
            <Button
              size="sm"
              disabled={!name.trim() || name.trim() === c.name}
              onClick={() => {
                renameClient(c.id, name.trim());
                toast.success("Client renamed");
              }}
            >
              Rename client
            </Button>
          }
        >
          <SettingRow
            label="Internal name"
            htmlFor="client-name"
            description="What the team calls this client in Campaign Forge. Content uses the name in content from Business."
            end
          >
            <Input id="client-name" className="h-9 md:max-w-xs" value={name} onChange={(e) => setName(e.target.value)} />
          </SettingRow>
        </Panel>
        <Section title="Danger zone">
          <Card className="border-destructive/40">
            <SettingRow
              label="Delete client"
              description={`Removes this client from Campaign Forge for everyone on the team. ${allowed ? "You can't undo this." : "Only an owner or admin can delete a client."}`}
              end
            >
              <Button variant="destructive" size="sm" disabled={!allowed} onClick={() => setConfirm(true)}>
                Delete client
              </Button>
            </SettingRow>
          </Card>
        </Section>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {c.name}?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-3 text-sm text-muted-foreground">
                <p>This removes from Campaign Forge:</p>
                <ul className="list-disc space-y-1 pl-5 text-foreground">
                  <li>business details and brand, including logo files</li>
                  <li>
                    {c.people.length} {c.people.length === 1 ? "person" : "people"} and {c.objects.length} reference object{c.objects.length === 1 ? "" : "s"}
                  </li>
                  <li>
                    {photoCount} photo{photoCount === 1 ? "" : "s"}
                  </li>
                </ul>
                <p>
                  {linkedVoices > 0
                    ? `The ${linkedVoices} ElevenLabs voice${linkedVoices === 1 ? "" : "s"} linked here stay${linkedVoices === 1 ? "s" : ""} in the ElevenLabs account.`
                    : "ElevenLabs voices stay in the ElevenLabs account."}{" "}
                  You can't undo this.
                </p>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep client</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => {
                deleteClient(c.id);
                toast.success(`${c.name} deleted`);
                navigate("/v2/clients");
              }}
            >
              Delete {c.name}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
