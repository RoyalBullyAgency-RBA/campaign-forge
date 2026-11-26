// PROTOTYPE, throwaway. A client's pages: the nameplate header, Profile (Business, Brand, People, Reference objects) and Settings.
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
import { Hint, PageHeader, Panel, PhotoEditor, PhotoTile, SectionLayout, StatusHint, UnsureMark, inkOn, isHex, mainColor, normHex, shortDate, timeAgo } from "./ui";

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

// ---- Header: the nameplate ----

function Nameplate({ c }: { c: Client }) {
  const color = mainColor(c) ?? "#18201C";
  const ink = inkOn(color);
  const name = c.business.nameInContent[0]?.value.trim();
  const phone = c.business.phones.find((p) => p.value.trim())?.value;
  return (
    <div className="relative overflow-hidden rounded-[12px] px-7 py-6 md:px-9 md:py-7" style={{ background: color, color: ink }}>
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-3">
        <div className="min-w-0">
          <h1 className={cn("cf2-wide break-words text-[2rem] font-extrabold leading-[1.05] md:text-[2.5rem]", !name && "opacity-60")}>{name || c.name}</h1>
          {!name && <p className="mt-2 text-sm opacity-80">This is the internal name. The name in content isn't set yet.</p>}
        </div>
        <p className={cn("cf2-wide cf2-tnum shrink-0 text-xl font-semibold md:text-2xl", !phone && "text-base font-normal opacity-70")}>{phone ?? "No phone yet"}</p>
      </div>
    </div>
  );
}

export function ClientHeader({ c }: { c: Client }) {
  const missing = missingForReady(c);
  return (
    <div className="mb-8">
      <Nameplate c={c} />
      <div className="mt-3 flex flex-wrap items-center justify-between gap-x-8 gap-y-2 px-1">
        {missing.length === 0 ? (
          <p className="flex items-center gap-1.5 font-medium text-success">
            <Check className="h-4 w-4" aria-hidden /> Ready for content
          </p>
        ) : (
          <p className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium">{missingSentence(missing)} before it's ready.</span>
            <Link to={`/v2/clients/${c.id}/profile/business?edit=1`} className="text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring">
              Add in Business
            </Link>
          </p>
        )}
        <p className="flex flex-wrap gap-x-5 text-sm text-muted-foreground">
          <span>Added {shortDate(c.createdAt)}</span>
          <span>
            Last edited {timeAgo(c.updatedAt)} by {c.updatedBy}
          </span>
        </p>
      </div>
    </div>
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
    <div className="grid gap-x-8 gap-y-2 py-4 first:pt-0 last:pb-0 md:grid-cols-[13rem_minmax(0,1fr)]">
      <div>
        <p className="font-medium">
          {def.label}
          {def.required ? null : <span className="ml-1.5 text-sm font-normal text-muted-foreground">optional</span>}
        </p>
        <p className="mt-0.5 text-sm text-muted-foreground">{def.description}</p>
      </div>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function FileSwatch({ entry }: { entry: Entry }) {
  return entry.previewUrl ? (
    <img src={entry.previewUrl} alt="" className="h-12 w-12 rounded border bg-white object-contain" />
  ) : (
    <span className="cf2-hatch flex h-12 w-12 items-center justify-center rounded border">
      <FileImage className="h-5 w-5 text-muted-foreground" aria-hidden />
    </span>
  );
}

function ValueView({ def, entries }: { def: FieldDef<string>; entries: Entry[] }) {
  if (entries.length === 0) return def.required ? <p className="font-medium">Needed. Not added yet.</p> : <p className="text-muted-foreground">Not added</p>;
  const chips = def.key === "services" || def.key === "cities" || def.key === "offers";
  if (chips)
    return (
      <ul className="flex flex-wrap gap-2">
        {entries.map((x) => (
          <li key={x.id} className="inline-flex items-center gap-1 rounded-md border bg-muted/50 px-2.5 py-1">
            {x.value}
            {x.unsure && <UnsureMark unsure={x.unsure} />}
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="space-y-2.5">
      {entries.map((x) => (
        <li key={x.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
          {def.kind === "color" && <span className="h-9 w-9 shrink-0 rounded-md border" style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }} aria-hidden />}
          {def.kind === "file" && <FileSwatch entry={x} />}
          <span className={cn(def.kind === "color" && "cf2-tnum font-medium", def.key === "nameInContent" && "cf2-wide text-lg font-semibold", def.key === "phones" && "cf2-tnum")}>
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
    <div className="space-y-2.5">
      {shown.map((x, i) => (
        <div key={x.id} className={cn("rounded-md", x.unsure && "border-l-[3px] border-warning bg-warning/[0.04] py-2 pl-3 pr-2")}>
          <div className="flex flex-wrap items-center gap-2">
            {def.kind === "color" && <span className="h-10 w-10 shrink-0 rounded-md border" style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }} aria-hidden />}
            {def.kind === "file" ? (
              <span className="flex min-w-0 flex-1 items-center gap-2.5">
                <FileSwatch entry={x} />
                <span className="truncate">{x.value}</span>
              </span>
            ) : (
              <Input
                value={x.value}
                onChange={(e) => update(x.id, { value: e.target.value })}
                placeholder={def.placeholder}
                aria-label={def.single ? def.label : `${def.label} ${i + 1}`}
                className={cn("min-w-[12rem] flex-1", def.kind === "color" && "cf2-tnum max-w-[9rem] uppercase", def.key === "nameInContent" && "cf2-wide font-semibold")}
              />
            )}
            {def.labelPlaceholder && (
              <Input value={x.label ?? ""} onChange={(e) => update(x.id, { label: e.target.value })} placeholder={def.labelPlaceholder} aria-label={`Label for ${x.value || def.label}`} className="w-44" />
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
              <Input value={x.unsure.note} onChange={(e) => update(x.id, { unsure: { ...x.unsure!, note: e.target.value } })} placeholder="What's uncertain" aria-label="Not sure: note" />
              <Input value={x.unsure.source} onChange={(e) => update(x.id, { unsure: { ...x.unsure!, source: e.target.value } })} placeholder="Where it came from" aria-label="Not sure: source" />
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
      <div className="divide-y">
        {defs.map((d) => (
          <FieldRow key={d.key} def={d}>
            <ValueView def={d} entries={values[d.key]} />
          </FieldRow>
        ))}
      </div>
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
          <Button variant="ghost" onClick={stop}>
            Cancel
          </Button>
          <Button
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
      <div className="divide-y">
        {defs.map((d) => (
          <FieldRow key={d.key} def={d}>
            <EntryEditor def={d} entries={draft[d.key]} onChange={(v) => setDraft({ ...draft, [d.key]: v })} />
          </FieldRow>
        ))}
      </div>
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
    <div className="space-y-4">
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
          <Hint>No reference objects. This is optional.</Hint>
        ) : (
          <div className="-my-1 divide-y">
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
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 py-4">
      <div className="w-48 shrink-0">
        <p className="font-semibold">{o.name}</p>
        <p className="text-sm text-muted-foreground">
          {o.photos.length} photo{o.photos.length === 1 ? "" : "s"}
        </p>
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
      <div className="-mx-3 my-1 rounded-md border border-primary/50 px-3 py-4 shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]">
        <div className="grid max-w-sm gap-1.5">
          <Label htmlFor={`obj-${o.id}`}>Name</Label>
          <Input id={`obj-${o.id}`} autoFocus value={draft.name} placeholder="Roof cricket" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
        </div>
        <p className="mb-2 mt-4 font-medium">Photos</p>
        <PhotoEditor photos={draft.photos} onChange={(photos) => setDraft({ ...draft, photos })} label={`Add photos of ${draft.name || "this object"}`} />
        <div className="mt-5 flex flex-wrap items-center gap-2">
          {!isNew && (
            <Button variant="ghost" className="mr-auto text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
              <Trash2 aria-hidden /> Delete object
            </Button>
          )}
          <Button variant="ghost" className={cn(isNew && "ml-auto")} onClick={cancel}>
            Cancel
          </Button>
          <Button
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
      <PageHeader title="Client settings" />
      <div className="max-w-[54rem] space-y-6">
        <Panel
          title="Internal name"
          description="What the team calls this client in Campaign Forge. Content uses the name in content from Business."
          footer={
            <Button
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
          <div className="grid max-w-md gap-1.5">
            <Label htmlFor="client-name">Internal name</Label>
            <Input id="client-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
        </Panel>
        <Panel title="Delete client" description="Removes this client from Campaign Forge for everyone on the team.">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <Hint className="max-w-[52ch]">{allowed ? "You can't undo this." : "Only an owner or admin can delete a client."}</Hint>
            <Button variant="destructive" disabled={!allowed} onClick={() => setConfirm(true)}>
              Delete client
            </Button>
          </div>
        </Panel>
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
