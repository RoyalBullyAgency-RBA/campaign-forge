// A client's pages: the page header, Profile (Business, Brand, People, Reference objects) and Settings.
import { Link, Navigate, useLocation, useNavigate } from "@tanstack/react-router";
import {
  Check,
  CircleAlert,
  FileImage,
  Pencil,
  Plus,
  Trash2,
  TriangleAlert,
  X,
} from "lucide-react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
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
import { clients, keys, useClient, useFileUrls, useWrite } from "@/data/queries";
import {
  BRAND_FIELDS,
  BUSINESS_FIELDS,
  isHex,
  missingSentence,
  needsLabel,
  normHex,
  type Client,
  type FactField,
  type RefObject,
} from "@/domain/clients";
import { canManage } from "@/domain/team";
import { shortDate, timeAgo } from "@/lib/clock";
import { cn } from "@/lib/utils";

import {
  blankEntry,
  brandDraft,
  businessDraft,
  toFacts,
  type Draft,
  type DraftEntry,
} from "./drafts";
import {
  BRAND_DEFS,
  BUSINESS_DEFS,
  SECTIONS,
  isSection,
  type FieldDef,
  type SectionKey,
} from "./fields";
import { useMember } from "./me";
import {
  ClientCtx,
  EditCtx,
  storedPhotos,
  useClientWrite,
  useEditLock,
  useLoaded,
} from "./client-context";
import { PeopleSection } from "./People";
import { ClientBadge } from "./Shell";
import { Loading, QueryError } from "./status";
import {
  Badge,
  Card,
  Hint,
  PageHeader,
  Panel,
  PhotoEditor,
  PhotoTile,
  Section,
  SettingRow,
  StatusTags,
  Tag,
  Tip,
  UnsureHover,
  UnsureMark,
  ValueBox,
} from "./ui";
import { newDraftPhoto } from "./photos";

const allPaths = (c: Client) => [
  ...c.brand.logo.map((l) => l.storagePath),
  ...c.people.flatMap((p) => p.photos.map((ph) => ph.storagePath)),
  ...c.objects.flatMap((o) => o.photos.map((ph) => ph.storagePath)),
];

/** Loads the client and its image links, or sends the browser back to Clients if it's gone. */
function WithClient({ id, children }: { id: string; children: ReactNode }) {
  const query = useClient(id);
  const paths = query.data ? allPaths(query.data) : [];
  const urls = useFileUrls(paths);
  if (query.isPending) return <Loading />;
  if (query.isError) return <QueryError error={query.error} />;
  if (!query.data) return <Navigate to="/clients" replace />;
  return (
    <ClientCtx.Provider value={{ client: query.data, urls: urls.data ?? {} }}>
      {children}
    </ClientCtx.Provider>
  );
}

export function EditButton({ id, label = "Edit" }: { id: string; label?: string }) {
  const { editing, start } = useEditLock();
  const blocked = editing !== null && editing !== id;
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => start(id)}
      disabled={blocked}
      title={blocked ? "Save or cancel the card you're editing first" : undefined}
    >
      <Pencil aria-hidden /> {label}
    </Button>
  );
}

// ---- Header ----

function businessUnsure(c: Client) {
  return Object.values(c.business)
    .flat()
    .filter((x) => x.unsure).length;
}

export function ClientHeader() {
  const { client: c } = useLoaded();
  return (
    <PageHeader
      leading={<ClientBadge name={c.name} size="lg" />}
      title={
        <span className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <span className="break-words">{c.name}</span>
          <span className="flex flex-wrap items-center gap-1.5">
            {c.missing.length === 0 ? (
              <Tag icon={Check}>Ready</Tag>
            ) : (
              <Link
                to="/clients/$clientId/profile"
                params={{ clientId: c.id }}
                search={{ edit: 1 }}
                title={`${missingSentence(c.missing)} before it's ready. Opens Business for editing.`}
                className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <Tag
                  tone="warning"
                  icon={TriangleAlert}
                  className="cursor-pointer transition-colors hover:border-warning/70 hover:bg-warning/20"
                >
                  {needsLabel(c.missing)}
                </Tag>
              </Link>
            )}
            {c.unsureCount > 0 && (
              <Tag tone="warning" icon={CircleAlert}>
                {c.unsureCount} not sure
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

// A section counts as "in view" once its top passes this line, measured from the top of the scroll area.
const SPY_LINE = 48;

// What a person does to scroll the page themselves: the wheel, a finger, the scrollbar, a key.
const OWN_SCROLLS = ["wheel", "touchmove", "pointerdown", "keydown"] as const;

// Keep the address in step with the section in view, without a router navigation.
function setHash(key: SectionKey) {
  const { pathname, search, hash } = window.location;
  if (hash !== `#${key}`)
    window.history.replaceState(window.history.state, "", `${pathname}${search}#${key}`);
}

export function ProfilePage({ clientId, edit }: { clientId: string; edit: boolean }) {
  return (
    <WithClient id={clientId}>
      <Profile edit={edit} />
    </WithClient>
  );
}

function Profile({ edit }: { edit: boolean }) {
  const { client: c } = useLoaded();
  const { hash } = useLocation();
  const navigate = useNavigate();
  const [editing, setEditing] = useState<string | null>(null);
  const [active, setActive] = useState<SectionKey>("business");
  const scroller = useRef<HTMLDivElement>(null);
  // After a jump, the clicked item stays highlighted, even if its section can't reach the top,
  // until the person scrolls the page themselves.
  const jumped = useRef(false);

  const scrollTo = useCallback((key: SectionKey) => {
    const area = scroller.current;
    const el = document.getElementById(key);
    if (!area || !el) return;
    jumped.current = true;
    setActive(key);
    setHash(key);
    const top =
      key === "business"
        ? 0
        : el.getBoundingClientRect().top - area.getBoundingClientRect().top + area.scrollTop;
    area.scrollTo({ top, behavior: "instant" });
  }, []);

  // "?edit=1" (from "Needs a phone" and "Add details") opens Business for editing.
  useEffect(() => {
    if (edit) {
      setEditing("business");
      void navigate({ to: ".", search: {}, hash: "business", replace: true });
      return;
    }
    if (isSection(hash)) requestAnimationFrame(() => scrollTo(hash));
  }, [edit, hash, navigate, scrollTo]);

  // Scrollspy: the last section whose top has passed the line is the one in view.
  useEffect(() => {
    const area = scroller.current;
    if (!area) return;
    const release = () => {
      jumped.current = false;
    };
    const onScroll = () => {
      if (jumped.current) return;
      const areaTop = area.getBoundingClientRect().top;
      let current: SectionKey = "business";
      if (area.scrollTop > 0 && area.scrollTop + area.clientHeight >= area.scrollHeight - 2)
        current = "objects";
      else
        for (const s of SECTIONS) {
          const el = document.getElementById(s.key);
          if (el && el.getBoundingClientRect().top - areaTop <= SPY_LINE) current = s.key;
        }
      setHash(current);
      setActive(current);
    };
    area.addEventListener("scroll", onScroll, { passive: true });
    for (const type of OWN_SCROLLS) area.addEventListener(type, release, { passive: true });
    return () => {
      area.removeEventListener("scroll", onScroll);
      for (const type of OWN_SCROLLS) area.removeEventListener(type, release);
    };
  }, []);

  const bizUnsure = businessUnsure(c);
  const tags: Record<SectionKey, ReactNode> = {
    business: <StatusTags missing={c.missing} unsure={bizUnsure} />,
    brand: <StatusTags optional unsure={c.unsureCount - bizUnsure} />,
    people: <StatusTags optional />,
    objects: <StatusTags optional />,
  };

  return (
    <EditCtx.Provider value={{ editing, start: setEditing, stop: () => setEditing(null) }}>
      <div className="shrink-0">
        <ClientHeader />
      </div>
      <div className="grid min-h-0 flex-1 grid-rows-[auto_minmax(0,1fr)] gap-6 lg:grid-cols-[18rem_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] xl:gap-8">
        <nav
          aria-label="Profile sections"
          className="flex gap-1 overflow-x-auto lg:flex-col lg:self-start lg:overflow-visible"
        >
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
                active === s.key
                  ? "bg-accent text-accent-foreground"
                  : "text-muted-foreground hover:bg-accent/30 hover:text-foreground",
              )}
            >
              <span>{s.title}</span>
              {tags[s.key]}
            </a>
          ))}
        </nav>
        {/* The only thing on the page that scrolls. */}
        <div
          ref={scroller}
          data-profile-scroll
          className="-mr-4 min-h-0 overflow-y-auto pb-8 pr-4 md:-mr-8 md:pr-8"
        >
          <div className="min-w-0 max-w-[56rem] space-y-12">
            <div id="business">
              <BusinessCard />
            </div>
            <div id="brand">
              <BrandCard />
            </div>
            <div id="people">
              <PeopleSection />
            </div>
            <div id="objects">
              <ObjectsSection />
            </div>
          </div>
        </div>
      </div>
    </EditCtx.Provider>
  );
}

// ---- Field values: read view and edit rows ----

function FieldRow({ def, children }: { def: FieldDef<FactField>; children: ReactNode }) {
  return (
    <SettingRow
      label={def.label}
      badge={def.required ? undefined : "optional"}
      description={def.description}
    >
      {children}
    </SettingRow>
  );
}

function FileSwatch({ url, small }: { url: string | undefined; small?: boolean }) {
  const size = small ? "h-6 w-6" : "h-10 w-10";
  return url ? (
    <img src={url} alt="" className={cn(size, "shrink-0 rounded border bg-muted object-contain")} />
  ) : (
    <span className={cn(size, "flex shrink-0 items-center justify-center rounded border bg-muted")}>
      <FileImage
        className={small ? "h-3.5 w-3.5 text-muted-foreground" : "h-4 w-4 text-muted-foreground"}
        aria-hidden
      />
    </span>
  );
}

type ViewEntry = {
  id: string;
  value: string;
  label: string | null;
  unsure: { note: string | null; source: string | null } | null;
  url?: string | undefined;
};

function ValueView({ def, entries }: { def: FieldDef<FactField>; entries: ViewEntry[] }) {
  if (entries.length === 0)
    return (
      <ValueBox empty className={cn(def.required && "border-warning/50 text-warning")}>
        {def.required ? "Needed. Not added yet." : "Not added"}
      </ValueBox>
    );
  if (def.chips)
    return (
      <ul className="flex flex-wrap gap-2">
        {entries.map((x) => (
          <li key={x.id} className="min-w-0 max-w-full">
            <UnsureHover unsure={x.unsure ?? undefined} className="max-w-full">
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
          <UnsureHover unsure={x.unsure ?? undefined}>
            <ValueBox unsure={!!x.unsure}>
              {def.kind === "color" && (
                <span
                  className="h-5 w-5 shrink-0 rounded border"
                  style={{ background: x.value }}
                  aria-hidden
                />
              )}
              {def.kind === "file" && <FileSwatch url={x.url} small />}
              <span
                className={cn(
                  "min-w-0 truncate",
                  def.kind === "color" && "tabular-nums",
                  def.key === "name_in_content" && "font-medium",
                )}
              >
                {x.value}
              </span>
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

function EntryEditor({
  def,
  entries,
  onChange,
}: {
  def: FieldDef<FactField>;
  entries: DraftEntry[];
  onChange: (e: DraftEntry[]) => void;
}) {
  const fileInput = useRef<HTMLInputElement>(null);
  // A single-value field always shows its one box, even before anything is typed in it.
  const shown = def.single && entries.length === 0 ? [blankEntry()] : entries;
  const update = (key: string, patch: Partial<DraftEntry>) =>
    onChange(shown.map((x) => (x.key === key ? { ...x, ...patch } : x)));
  return (
    <div className="space-y-2">
      {shown.map((x, i) => (
        <div key={x.key}>
          <div className="flex flex-wrap items-center gap-2">
            {def.kind === "color" && (
              <span
                className="h-9 w-9 shrink-0 rounded-md border"
                style={{ background: isHex(x.value) ? normHex(x.value) : "transparent" }}
                aria-hidden
              />
            )}
            {def.kind === "file" ? (
              <span className="flex min-w-0 flex-1 items-center gap-2">
                <FileSwatch url={x.logo?.url} />
                <span className="truncate">{x.logo?.name}</span>
              </span>
            ) : (
              <Input
                value={x.value}
                onChange={(e) => update(x.key, { value: e.target.value })}
                placeholder={def.placeholder}
                aria-label={def.single ? def.label : `${def.label} ${i + 1}`}
                className={cn(
                  "h-9 min-w-[8rem] flex-1",
                  def.kind === "color" && "max-w-[9rem] uppercase tabular-nums",
                  x.unsure && "border-warning/70",
                )}
              />
            )}
            {def.labelPlaceholder && (
              <Input
                value={x.label}
                onChange={(e) => update(x.key, { label: e.target.value })}
                placeholder={def.labelPlaceholder}
                aria-label={`Label for ${x.value || x.logo?.name || `${def.label} ${i + 1}`}`}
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
                className={cn(
                  x.unsure
                    ? "h-9 text-warning hover:text-warning"
                    : "h-9 w-9 text-muted-foreground",
                )}
                onClick={() =>
                  update(x.key, { unsure: x.unsure ? null : { note: "", source: "" } })
                }
              >
                <CircleAlert aria-hidden /> {x.unsure && "Not sure"}
              </Button>
            </Tip>
            {!def.single && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 text-muted-foreground hover:text-destructive-text"
                aria-label={`Remove ${x.value || x.logo?.name || "entry"}`}
                onClick={() => onChange(entries.filter((y) => y.key !== x.key))}
              >
                <X aria-hidden />
              </Button>
            )}
          </div>
          {x.unsure && (
            <div className="ml-1 mt-2 grid gap-2 border-l-2 border-warning/50 pl-3 sm:grid-cols-2">
              <Input
                className="h-9"
                value={x.unsure.note}
                onChange={(e) =>
                  update(x.key, {
                    unsure: { note: e.target.value, source: x.unsure?.source ?? "" },
                  })
                }
                placeholder="What's uncertain"
                aria-label="Not sure: note"
              />
              <Input
                className="h-9"
                value={x.unsure.source}
                onChange={(e) =>
                  update(x.key, { unsure: { note: x.unsure?.note ?? "", source: e.target.value } })
                }
                placeholder="Where it came from"
                aria-label="Not sure: source"
              />
            </div>
          )}
        </div>
      ))}
      {!def.single &&
        (def.kind === "file" ? (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => fileInput.current?.click()}
            >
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
                onChange([
                  ...entries,
                  ...files.map((f): DraftEntry => ({ ...blankEntry(), logo: newDraftPhoto(f) })),
                ]);
                ev.target.value = "";
              }}
            />
          </>
        ) : (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onChange([...entries, blankEntry()])}
          >
            <Plus aria-hidden /> {def.addLabel}
          </Button>
        ))}
    </div>
  );
}

function FieldsCard<K extends FactField>({
  id,
  title,
  description,
  defs,
  view,
  draft,
  version,
  onSave,
  saving,
}: {
  id: string;
  title: string;
  description: string;
  defs: FieldDef<K>[];
  view: Record<K, ViewEntry[]>;
  draft: () => Draft<K>;
  /** The card's version, which the editor reads when it opens and hands back on save. */
  version: number;
  onSave: (d: Draft<K>, read: number, done: () => void) => unknown;
  saving: boolean;
}) {
  const { editing } = useEditLock();
  if (editing === id)
    return (
      <FieldsEditor
        title={title}
        description={description}
        defs={defs}
        initial={draft}
        version={version}
        onSave={onSave}
        saving={saving}
      />
    );
  return (
    <Panel title={title} description={description} actions={<EditButton id={id} />}>
      {defs.map((d) => (
        <FieldRow key={d.key} def={d}>
          <ValueView def={d} entries={view[d.key]} />
        </FieldRow>
      ))}
    </Panel>
  );
}

// Mounted only while editing, so the draft always starts from what's saved.
function FieldsEditor<K extends FactField>({
  title,
  description,
  defs,
  initial,
  version,
  onSave,
  saving,
}: {
  title: string;
  description: string;
  defs: FieldDef<K>[];
  initial: () => Draft<K>;
  /** The card's version, which the editor reads when it opens and hands back on save. */
  version: number;
  onSave: (d: Draft<K>, read: number, done: () => void) => unknown;
  saving: boolean;
}) {
  const { stop } = useEditLock();
  const [draft, setDraft] = useState(initial);
  const [read] = useState(version);
  return (
    <Panel
      title={title}
      description={description}
      editing
      // Cancel and Save take the Edit button's place, and the heading sticks while the card is edited.
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={stop} disabled={saving}>
            Cancel
          </Button>
          <Button size="sm" disabled={saving} onClick={() => onSave(draft, read, stop)}>
            Save {title.toLowerCase()}
          </Button>
        </>
      }
    >
      {defs.map((d) => (
        <FieldRow key={d.key} def={d}>
          <EntryEditor
            def={d}
            entries={draft[d.key]}
            onChange={(v) => setDraft({ ...draft, [d.key]: v })}
          />
        </FieldRow>
      ))}
    </Panel>
  );
}

function useSaveCard(card: "business" | "brand", title: string) {
  const { client } = useLoaded();
  const save = useClientWrite(clients.saveCard);
  return {
    saving: save.isPending,
    onSave: <K extends FactField>(
      fields: readonly K[],
      draft: Draft<K>,
      read: number,
      done: () => void,
    ) => {
      const { facts, problems } = toFacts(fields, draft);
      if (problems.length) {
        toast.error(problems.join(" "));
        return;
      }
      return save.mutate([client, card, facts, read], {
        onSuccess: () => {
          done();
          toast.success(`${title} saved`);
        },
      });
    },
  };
}

function BusinessCard() {
  const { client: c } = useLoaded();
  const { saving, onSave } = useSaveCard("business", "Business");
  return (
    <FieldsCard
      id="business"
      title="Business"
      description="Only the name in content and one phone are required. The rest is there when it helps."
      defs={BUSINESS_DEFS}
      view={c.business}
      draft={() => businessDraft(c.business)}
      version={c.cardVersions.business}
      onSave={(d, read, done) => onSave(BUSINESS_FIELDS, d, read, done)}
      saving={saving}
    />
  );
}

function BrandCard() {
  const { client: c, urls } = useLoaded();
  const { saving, onSave } = useSaveCard("brand", "Brand");
  return (
    <FieldsCard
      id="brand"
      title="Brand"
      description="Files and colors the team can reach for. Nothing here is required."
      defs={BRAND_DEFS}
      view={{
        logo: c.brand.logo.map((l) => ({ ...l, url: urls[l.storagePath] })),
        color: c.brand.color,
        tagline: c.brand.tagline,
      }}
      draft={() => brandDraft(c.brand, urls)}
      version={c.cardVersions.brand}
      onSave={(d, read, done) => onSave(BRAND_FIELDS, d, read, done)}
      saving={saving}
    />
  );
}

// ---- Reference objects ----

function ObjectsSection() {
  const { client: c } = useLoaded();
  const { editing, start } = useEditLock();
  const [adding, setAdding] = useState(false);
  return (
    <Panel
      title="Reference objects"
      description="Things AI gets wrong without a photo, like a roof cricket. Add a few photos of the same thing from different angles."
      actions={
        <Button
          variant="outline"
          size="sm"
          disabled={editing !== null}
          onClick={() => {
            setAdding(true);
            start("new-object");
          }}
        >
          <Plus aria-hidden /> Add object
        </Button>
      }
    >
      {c.objects.length === 0 && !adding ? (
        <Hint className="px-4 py-3">No reference objects. This is optional.</Hint>
      ) : (
        <div className="divide-y">
          {c.objects.map((o) => (
            <ObjectRow key={o.id} o={o} />
          ))}
          {adding && editing === "new-object" && (
            <ObjectEditor o={null} onDone={() => setAdding(false)} />
          )}
        </div>
      )}
    </Panel>
  );
}

function ObjectRow({ o }: { o: RefObject }) {
  const { editing } = useEditLock();
  const { urls } = useLoaded();
  if (editing === o.id) return <ObjectEditor o={o} onDone={() => undefined} />;
  return (
    <div className="flex flex-wrap items-start gap-x-6 gap-y-3 px-4 py-3">
      <div className="w-48 shrink-0">
        <p className="text-sm font-medium leading-6">{o.name}</p>
        <Hint>
          {o.photos.length} photo{o.photos.length === 1 ? "" : "s"}
        </Hint>
      </div>
      <div className="flex min-w-0 flex-1 flex-wrap gap-2">
        {o.photos.length === 0 ? (
          <Hint>No photos yet.</Hint>
        ) : (
          o.photos.map((p) => (
            <PhotoTile key={p.id} name={p.fileName} url={urls[p.storagePath]} size="sm" />
          ))
        )}
      </div>
      <EditButton id={o.id} />
    </div>
  );
}

function ObjectEditor({ o, onDone }: { o: RefObject | null; onDone: () => void }) {
  const { stop } = useEditLock();
  const { client, urls } = useLoaded();
  const [opened] = useState(o && { id: o.id, version: o.version });
  const [name, setName] = useState(o?.name ?? "");
  const [photos, setPhotos] = useState(() => storedPhotos(o?.photos ?? [], urls));
  const [confirm, setConfirm] = useState(false);
  const save = useClientWrite(clients.saveObject);
  const remove = useClientWrite(clients.removeObject);
  const finish = () => {
    stop();
    onDone();
  };

  return (
    <div className="bg-muted/30">
      <div className="sticky top-0 z-10 flex flex-wrap items-center justify-between gap-3 border-b bg-card px-4 py-3">
        <p className="text-sm font-medium leading-6">{o ? `Editing ${o.name}` : "New object"}</p>
        <div className="flex shrink-0 items-center gap-2">
          <Button variant="ghost" size="sm" onClick={finish} disabled={save.isPending}>
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={!name.trim() || save.isPending}
            onClick={() =>
              save.mutate([client, { opened, name, photos: photos.map((p) => p.input) }], {
                onSuccess: () => {
                  finish();
                  toast.success(o ? "Object saved" : "Object added");
                },
              })
            }
          >
            {o ? "Save object" : "Add object"}
          </Button>
        </div>
      </div>
      <div className="p-4">
        <div className="grid max-w-sm gap-1.5">
          <Label htmlFor={`obj-${o?.id ?? "new"}`}>Name</Label>
          <Input
            id={`obj-${o?.id ?? "new"}`}
            className="h-9"
            autoFocus
            value={name}
            placeholder="Roof cricket"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <p className="mb-2 mt-4 text-sm font-medium">Photos</p>
        <PhotoEditor
          photos={photos}
          onChange={setPhotos}
          label={`Add photos of ${name || "this object"}`}
        />
        {o && (
          <Button
            variant="ghost"
            size="sm"
            className="-ml-2 mt-4 text-destructive-text hover:text-destructive-text"
            onClick={() => setConfirm(true)}
          >
            <Trash2 aria-hidden /> Delete object
          </Button>
        )}
      </div>
      {o && (
        <AlertDialog open={confirm} onOpenChange={setConfirm}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete {o.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes the object and its {o.photos.length} photos from this client.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep it</AlertDialogCancel>
              <AlertDialogAction
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                onClick={() => void remove.mutate([o], { onSuccess: finish })}
              >
                Delete object
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

// ---- Client Settings ----

export function ClientSettingsPage({ clientId }: { clientId: string }) {
  return (
    <WithClient id={clientId}>
      <ClientSettings />
    </WithClient>
  );
}

function ClientSettings() {
  const { client: c } = useLoaded();
  const me = useMember();
  const [name, setName] = useState(c.name);
  // The name was read at this version. A rename by someone else since then refuses ours.
  const [opened, setOpened] = useState({ id: c.id, version: c.version });
  const [confirm, setConfirm] = useState(false);
  const navigate = useNavigate();
  const rename = useClientWrite(clients.renameClient);
  const remove = useWrite(clients.deleteClient, () => [keys.clients]);
  const linkedVoices = new Set(c.people.map((p) => p.voiceId).filter(Boolean)).size;
  const photoCount =
    c.people.reduce((a, p) => a + p.photos.length, 0) +
    c.objects.reduce((a, o) => a + o.photos.length, 0);
  const allowed = canManage(me.role);

  return (
    <>
      <ClientHeader />
      <div className="max-w-[52rem] space-y-8">
        <Panel
          title="General"
          footer={
            <Button
              size="sm"
              disabled={!name.trim() || name.trim() === c.name || rename.isPending}
              onClick={() =>
                rename.mutate([opened, name], {
                  onSuccess: (version) => {
                    setOpened({ id: c.id, version });
                    toast.success("Client renamed");
                  },
                })
              }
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
            <Input
              id="client-name"
              className="h-9 md:max-w-xs"
              value={name}
              onChange={(e) => setName(e.target.value)}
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
              <Button
                variant="destructive"
                size="sm"
                disabled={!allowed}
                onClick={() => setConfirm(true)}
              >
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
                    {c.people.length} {c.people.length === 1 ? "person" : "people"} and{" "}
                    {c.objects.length} reference object{c.objects.length === 1 ? "" : "s"}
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
              onClick={() =>
                void remove.mutate([c], {
                  onSuccess: () => {
                    toast.success(`${c.name} deleted`);
                    void navigate({ to: "/clients" });
                  },
                })
              }
            >
              Delete {c.name}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
