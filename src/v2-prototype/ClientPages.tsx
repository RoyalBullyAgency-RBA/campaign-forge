// PROTOTYPE, throwaway. A client's pages: the page header, Profile (Business, Brand, People, Reference objects) and Settings.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, useLocation, useNavigate, useParams } from "react-router-dom";
import { Check, CircleAlert, ExternalLink, FileImage, Pencil, Plus, Trash2, TriangleAlert, X } from "lucide-react";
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
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  BRAND_FIELDS,
  BUSINESS_FIELDS,
  SECTIONS,
  IPA_MODELS,
  missingForReady,
  missingSentence,
  newId,
  toCheckCount,
  type Client,
  type Entry,
  type FieldDef,
  type RefObject,
  type SectionKey,
  type VoiceModelId,
  voiceModel,
} from "./data";
import { PeopleSection } from "./People";
import { canManage, useStore } from "./store";
import { ClientBadge } from "./Shell";
import { Badge, Card, Hint, PageHeader, Panel, PhotoEditor, PhotoTile, Section, SettingRow, StatusTags, Tag, Tip, UnsureHover, UnsureMark, ValueBox, isHex, needsLabel, normHex, shortDate, timeAgo } from "./ui";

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

function businessUnsure(c: Client) {
  return Object.values(c.business).flat().filter((x) => x.unsure).length;
}

export function ClientHeader({ c }: { c: Client }) {
  const missing = missingForReady(c);
  const unsure = toCheckCount(c);
  return (
    <PageHeader
      leading={<ClientBadge c={c} size="lg" />}
      title={
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="break-words">{c.name}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            {missing.length === 0 ? (
              <Tag icon={Check}>Ready</Tag>
            ) : (
              // Jumps to Business and opens it for editing.
              <Link
                to={`/v2/clients/${c.id}/profile?edit=1#business`}
                title={`${missingSentence(missing)} before it's ready. Opens Business for editing.`}
                className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Tag tone="warning" icon={TriangleAlert} className="cursor-pointer transition-colors hover:border-warning/70 hover:bg-warning/20">
                  {needsLabel(missing)}
                </Tag>
              </Link>
            )}
            {unsure > 0 && (
              <Tag tone="warning" icon={CircleAlert}>
                {unsure} not sure
              </Tag>
            )}
          </span>
        </span>
      }
      description={
        <>
          Added {shortDate(c.createdAt)} · Last edited {timeAgo(c.updatedAt)} by {c.updatedBy}
        </>
      }
    />
  );
}

// ---- Profile: every section stacked in one scroll area, beside a section list that follows the scroll ----
// The frame, the client header and the section list hold still (Shell fixes the page height); only the sections scroll.

const isSection = (v: string): v is SectionKey => SECTIONS.some((s) => s.key === v);
// A section counts as "in view" once its top passes this line, measured from the top of the scroll area.
const SPY_LINE = 48;

// Keep the address in step with the section in view, without a router navigation.
function setHash(key: SectionKey) {
  const { pathname, search, hash } = window.location;
  if (hash !== `#${key}`) window.history.replaceState(window.history.state, "", `${pathname}${search}#${key}`);
}

export function ProfilePage() {
  const c = useCurrentClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<string | null>(null);
  const [active, setActive] = useState<SectionKey>("business");
  const scroller = useRef<HTMLDivElement>(null);
  // Right after a jump, the clicked item stays highlighted even if its section can't reach the top.
  const lockUntil = useRef(0);

  // On this page, dialogs, popovers and tooltips only fade, briefly (see prototype.css).
  useEffect(() => {
    document.documentElement.classList.add("cf2-still");
    return () => document.documentElement.classList.remove("cf2-still");
  }, []);

  // Jumps are instant: no smooth scrolling.
  const scrollTo = useCallback((key: SectionKey) => {
    const area = scroller.current;
    const el = document.getElementById(key);
    if (!area || !el) return;
    lockUntil.current = Date.now() + 150;
    setActive(key);
    setHash(key);
    const top = key === SECTIONS[0].key ? 0 : el.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
    area.scrollTo({ top, behavior: "instant" });
  }, []);

  // On arrival (and from the "Needs a phone" tag): scroll to the hash, and "?edit=1" opens Business for editing.
  const { hash, search, pathname } = location;
  useEffect(() => {
    if (new URLSearchParams(search).get("edit") === "1") {
      setEditing("business");
      navigate({ pathname, hash: "business" }, { replace: true });
      return;
    }
    const key = hash.slice(1);
    if (isSection(key)) requestAnimationFrame(() => scrollTo(key));
  }, [location.key, hash, search, pathname, navigate, scrollTo]);

  // Scrollspy: the last section whose top has passed the line is the one in view. At the very bottom it's the last section.
  const hasClient = !!c;
  useEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const onScroll = () => {
      if (Date.now() < lockUntil.current) return;
      const areaTop = area.getBoundingClientRect().top;
      let current: SectionKey = SECTIONS[0].key;
      if (area.scrollTop > 0 && area.scrollTop + area.clientHeight >= area.scrollHeight - 2) current = SECTIONS[SECTIONS.length - 1].key;
      else
        for (const s of SECTIONS) {
          const el = document.getElementById(s.key);
          if (el && el.getBoundingClientRect().top - areaTop <= SPY_LINE) current = s.key;
        }
      setHash(current);
      setActive(current);
    };
    area.addEventListener("scroll", onScroll, { passive: true });
    return () => area.removeEventListener("scroll", onScroll);
  }, [hasClient]);

  if (!c) return <Navigate to="/v2/clients" replace />;

  const missing = missingForReady(c);
  const bizUnsure = businessUnsure(c);
  const tags: Record<SectionKey, ReactNode> = {
    business: <StatusTags missing={missing} unsure={bizUnsure} />,
    brand: <StatusTags optional unsure={toCheckCount(c) - bizUnsure} />,
    people: <StatusTags optional />,
    objects: <StatusTags optional />,
  };

  return (
    <EditCtx.Provider value={{ editing, start: setEditing, stop: () => setEditing(null) }}>
      <div className="shrink-0">
        <ClientHeader c={c} />
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:gap-8">
        <nav aria-label="Profile sections" className="flex gap-1 overflow-x-auto lg:flex-col lg:self-start lg:overflow-visible">
          {SECTIONS.map((s) => (
            <a
              key={s.key}
              href={`#${s.key}`}
              aria-current={active === s.key ? "location" : undefined}
              onClick={(e) => {
                e.preventDefault();
                scrollTo(s.key);
              }}
              className={cn(
                "flex min-h-10 shrink-0 flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-lg px-2.5 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                active === s.key ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-accent/30 hover:text-foreground",
              )}
            >
              <span>{s.title}</span>
              {tags[s.key]}
            </a>
          ))}
        </nav>
        {/* The only thing on the page that scrolls. It ends just above the prototype bar, so a little bottom padding is enough. */}
        <div ref={scroller} data-profile-scroll className="-mr-4 min-h-0 overflow-y-auto pb-8 pr-4 md:-mr-8 md:pr-8">
          <div className="min-w-0 max-w-[56rem] space-y-12">
            <div id="business">
              <BusinessCard c={c} />
            </div>
            <div id="brand">
              <BrandCard c={c} />
            </div>
            <div id="people">
              <PeopleSection c={c} />
            </div>
            <div id="objects">
              <ObjectsSection c={c} />
            </div>
          </div>
        </div>
      </div>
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

function FileSwatch({ entry, small }: { entry: Entry; small?: boolean }) {
  const size = small ? "h-6 w-6" : "h-10 w-10";
  return entry.previewUrl ? (
    <img src={entry.previewUrl} alt="" className={cn(size, "shrink-0 rounded border bg-muted object-contain")} />
  ) : (
    <span className={cn(size, "flex shrink-0 items-center justify-center rounded border bg-muted")}>
      <FileImage className={small ? "h-3.5 w-3.5 text-muted-foreground" : "h-4 w-4 text-muted-foreground"} aria-hidden />
    </span>
  );
}

// A website opens in a new tab and an email opens a new message. A website typed without https:// gets it.
function linkOf(key: string, value: string) {
  const v = value.trim();
  if (!v) return undefined;
  if (key === "websites") return /^https?:\/\//i.test(v) ? v : `https://${v}`;
  if (key === "emails") return v.includes("@") ? `mailto:${v}` : undefined;
  return undefined;
}

function ValueView({ def, entries }: { def: FieldDef<string>; entries: Entry[] }) {
  if (entries.length === 0)
    return (
      <ValueBox empty className={cn(def.required && "border-warning/50 text-warning")}>
        {def.required ? "Needed. Not added yet." : "Not added"}
      </ValueBox>
    );
  const chips = def.key === "services" || def.key === "cities" || def.key === "offers";
  // A list of short values: each its own box, like a single value's, wrapping with an 8px gap.
  if (chips)
    return (
      <ul className="flex flex-wrap gap-2">
        {entries.map((x) => (
          <li key={x.id} className="min-w-0 max-w-full">
            <UnsureHover unsure={x.unsure} className="max-w-full">
              <ValueBox unsure={!!x.unsure} className="w-auto">
                <span className="min-w-0 truncate">{x.value}</span>
                {x.unsure && <UnsureMark />}
              </ValueBox>
            </UnsureHover>
          </li>
        ))}
      </ul>
    );
  return (
    <ul className="space-y-2">
      {entries.map((x) => (
        <li key={x.id}>
          <UnsureHover unsure={x.unsure}>
          <ValueBox unsure={!!x.unsure}>
            {def.kind === "color" && <span className="h-5 w-5 shrink-0 rounded border" style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }} aria-hidden />}
            {def.kind === "file" && <FileSwatch entry={x} small />}
            {linkOf(def.key, x.value) ? (
              <a
                href={linkOf(def.key, x.value)}
                target={def.key === "websites" ? "_blank" : undefined}
                rel="noreferrer"
                className="inline-flex min-w-0 items-center gap-1.5 underline-offset-4 hover:underline"
                title={def.key === "websites" ? `Open ${x.value} in a new tab` : `Write to ${x.value}`}
              >
                <span className="min-w-0 truncate">{x.value}</span>
                {def.key === "websites" && <ExternalLink className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden />}
              </a>
            ) : (
              <span className={cn("min-w-0 truncate", def.kind === "color" && "tabular-nums", def.key === "nameInContent" && "font-medium")}>
                {def.kind === "color" && isHex(x.value) ? normHex(x.value) : x.value}
              </span>
            )}
            <span className="ml-auto flex shrink-0 items-center gap-1.5">
              {x.label && <Badge>{x.label}</Badge>}
              {x.unsure && <UnsureMark />}
            </span>
          </ValueBox>
          </UnsureHover>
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
        <div key={x.id}>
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
                className={cn("h-9 min-w-[8rem] flex-1", def.kind === "color" && "max-w-[9rem] tabular-nums uppercase", x.unsure && "border-warning/70")}
              />
            )}
            {def.labelPlaceholder && (
              <Input
                value={x.label ?? ""}
                onChange={(e) => update(x.id, { label: e.target.value })}
                placeholder={def.labelPlaceholder}
                aria-label={`Label for ${x.value || def.label}`}
                className={cn("h-9 w-32", x.unsure && "border-warning/70")}
              />
            )}
            <Tip label={x.unsure ? "Unmark not sure" : "Mark not sure"}>
              <Button
                type="button"
                variant="ghost"
                size={x.unsure ? "sm" : "icon"}
                aria-pressed={!!x.unsure}
                aria-label={x.unsure ? "Unmark not sure" : "Mark not sure"}
                className={cn(x.unsure ? "h-9 text-warning hover:text-warning" : "h-9 w-9 text-muted-foreground")}
                onClick={() => update(x.id, { unsure: x.unsure ? undefined : { note: "", source: "" } })}
              >
                <CircleAlert aria-hidden /> {x.unsure && "Not sure"}
              </Button>
            </Tip>
            {!def.single && (
              <Button type="button" variant="ghost" size="icon" className="h-9 w-9 text-muted-foreground hover:text-destructive" aria-label={`Remove ${x.value || "entry"}`} onClick={() => onChange(entries.filter((y) => y.id !== x.id))}>
                <X aria-hidden />
              </Button>
            )}
          </div>
          {x.unsure && (
            <div className="ml-1 mt-2 grid gap-2 border-l-2 border-warning/50 pl-3 sm:grid-cols-2">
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
      // Cancel and Save take the Edit button's place, and the heading sticks while the card is edited.
      actions={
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
      description="How customers reach the business. Services, offers and cities served are left to each reel's copy."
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
        description="Anything that appears but never speaks: a roof cricket, the truck, a crew member in the background. Objects have no voice. Add a few photos from different angles."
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
      <div className="bg-muted/30">
        {/* Cancel and Save sit where the Edit button was, and stay in reach while the object is edited. */}
        <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-3">
          <p className="text-sm font-medium leading-6">{isNew ? "New object" : `Editing ${o.name}`}</p>
          <div className="flex shrink-0 items-center gap-2">
            <Button variant="ghost" size="sm" onClick={cancel}>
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
        </div>
        <div className="p-4">
          <div className="grid max-w-sm gap-1.5">
            <Label htmlFor={`obj-${o.id}`}>Name</Label>
            <Input id={`obj-${o.id}`} className="h-9" autoFocus value={draft.name} placeholder="Roof cricket" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
          </div>
          <p className="mb-2 mt-4 text-sm font-medium">Photos</p>
          <PhotoEditor photos={draft.photos} onChange={(photos) => setDraft({ ...draft, photos })} label={`Add photos of ${draft.name || "this object"}`} />
          {!isNew && (
            <Button variant="ghost" size="sm" className="-ml-2 mt-4 text-destructive hover:text-destructive" onClick={() => setConfirm(true)}>
              <Trash2 aria-hidden /> Delete object
            </Button>
          )}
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
  const { renameClient, deleteClient, viewAs, setVoiceModel, setTone } = useStore();
  const [name, setName] = useState(c?.name ?? "");
  const [tone, setToneText] = useState(c?.tone ?? "");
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
        <Panel title="Voice" description="Used for every voice-over and every Hear it for this client.">
          <SettingRow
            label="Voice model"
            htmlFor="voice-model"
            description="Only models that apply a person's IPA are offered."
            end
          >
            <Select
              value={c.voiceModel}
              onValueChange={(v) => {
                const m = voiceModel(v as VoiceModelId);
                setVoiceModel(c.id, m.id, m.name);
                toast.success(`Voice model set to ${m.name}`);
              }}
            >
              <SelectTrigger id="voice-model" className="h-9 md:w-72">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {IPA_MODELS.map((m) => (
                  <SelectItem key={m.id} value={m.id}>
                    {m.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </SettingRow>
          <SettingRow label="Tone" htmlFor="voice-tone" description="How this client sounds in every reel. Set once here; nobody picks a tone per reel." end>
            <Input
              id="voice-tone"
              className="h-9 md:w-72"
              value={tone}
              placeholder="Calm, steady, confident"
              onChange={(e) => setToneText(e.target.value)}
              onBlur={() => {
                if (tone.trim() && tone.trim() !== c.tone) {
                  setTone(c.id, tone.trim());
                  toast.success("Tone saved");
                }
              }}
            />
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
