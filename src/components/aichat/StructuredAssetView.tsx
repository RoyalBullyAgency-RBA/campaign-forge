// Renders any structured asset output (every canonical asset_type) as clearly
// separated, labelled cards instead of one undivided wall of markdown.
//
// The renderer is shape-driven, so it degrades gracefully for asset types it
// has no explicit knowledge of: arrays of objects become numbered item cards,
// nested objects become sub-sections, and scalars become labelled rows.

import ReactMarkdown from "react-markdown";
import { CopyButton } from "@/components/shared/CopyButton";

type Json = unknown;

/** Keys that are metadata about the payload, never body content. */
const HIDDEN_KEYS = new Set(["asset_type", "campaign_name", "index", "public_url", "file_path"]);

/** Keys that most naturally act as the title of an item card. */
const TITLE_KEYS = [
  "email_label",
  "item_title",
  "offer_name",
  "pillar_name",
  "channel_label",
  "category_label",
  "intent_label",
  "scene_role",
  "heading",
  "headline",
  "question",
  "title",
  "angle",
  "size",
  "test_variable",
  "objection",
  "button_text",
];

/** Long-form fields that should be rendered as prose rather than a compact row. */
const PROSE_KEYS = new Set([
  "body_copy",
  "body_text",
  "body_markdown",
  "full_page_markdown",
  "full_script_text",
  "caption_text",
  "paragraph",
  "answer",
  "voiceover",
  "summary",
  "campaign_overview",
  "introduction_hook",
  "supporting_paragraph",
]);
/** Preferred reading order: short identifying fields before long body copy. */
const FIELD_ORDER = [
  "subject_line",
  "preview_text",
  "primary_angle",
  "core_angle",
  "primary_hook",
  "size",
  "duration_seconds",
  "platform_fit",
  "length_type",
  "tone_style",
];

function fieldRank(key: string): number {
  const i = FIELD_ORDER.indexOf(key);
  if (i !== -1) return i;
  if (PROSE_KEYS.has(key)) return 100;
  if (key.includes("cta") || key === "hashtags" || key === "notes") return 200;
  return 50;
}


function humanize(key: string): string {
  return key
    .replace(/_/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .replace(/\bCta\b/g, "CTA")
    .replace(/\bUtm\b/g, "UTM")
    .replace(/\bOg\b/g, "OG")
    .replace(/\bAb\b/g, "A/B")
    .replace(/\bSeo\b/g, "SEO")
    .replace(/\bFaq\b/g, "FAQ");
}

function isPlainObject(v: Json): v is Record<string, unknown> {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

function isEmpty(v: Json): boolean {
  if (v === null || v === undefined) return true;
  if (typeof v === "string") return v.trim().length === 0;
  if (Array.isArray(v)) return v.length === 0;
  if (isPlainObject(v)) return Object.keys(v).length === 0;
  return false;
}

function pickTitle(obj: Record<string, unknown>): { title: string | null; usedKey: string | null } {
  for (const k of TITLE_KEYS) {
    const v = obj[k];
    if (typeof v === "string" && v.trim()) return { title: v.trim(), usedKey: k };
  }
  return { title: null, usedKey: null };
}

/** Flattens an object/array into copyable plain text. */
function toPlainText(value: Json, depth = 0): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map((v) => toPlainText(v, depth + 1)).filter(Boolean).join("\n");
  if (isPlainObject(value)) {
    return Object.entries(value)
      .filter(([k, v]) => !HIDDEN_KEYS.has(k) && !isEmpty(v))
      .map(([k, v]) => `${humanize(k)}: ${toPlainText(v, depth + 1)}`)
      .join("\n");
  }
  return "";
}

function StringList({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((s, i) => (
        <span
          key={i}
          className="rounded-full border border-border/70 bg-muted/50 px-2 py-0.5 text-[11px] text-foreground"
        >
          {s}
        </span>
      ))}
    </div>
  );
}

function Prose({ text }: { text: string }) {
  return (
    <div className="chat-prose max-w-none break-words">
      <ReactMarkdown>{text}</ReactMarkdown>
    </div>
  );
}

/** A single label + value pair inside an item card. */
function Field({ label, value }: { label: string; value: Json }) {
  if (isEmpty(value)) return null;

  if (Array.isArray(value) && value.every((v) => typeof v === "string")) {
    return (
      <div className="space-y-1">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <StringList items={value as string[]} />
      </div>
    );
  }

  if (Array.isArray(value)) {
    return (
      <div className="space-y-1.5">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <div className="space-y-1.5">
          {value.map((entry, i) => (
            <div key={i} className="rounded-md border border-border/60 bg-background/40 p-2">
              <ObjectFields value={entry} />
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isPlainObject(value)) {
    return (
      <div className="space-y-1.5">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <div className="rounded-md border border-border/60 bg-background/40 p-2">
          <ObjectFields value={value} />
        </div>
      </div>
    );
  }

  const text = String(value);
  const long = text.length > 160 || text.includes("\n");

  if (long) {
    return (
      <div className="space-y-1">
        <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</p>
        <Prose text={text} />
      </div>
    );
  }

  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
      <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">{label}</span>
      <span className="min-w-0 flex-1 text-sm text-foreground">{text}</span>
    </div>
  );
}

function ObjectFields({ value, skipKeys = [] }: { value: Json; skipKeys?: string[] }) {
  if (typeof value === "string") return <Prose text={value} />;
  if (typeof value === "number" || typeof value === "boolean") {
    return <p className="text-sm text-foreground">{String(value)}</p>;
  }
  if (!isPlainObject(value)) return null;

  const skip = new Set([...skipKeys, ...HIDDEN_KEYS]);
  const entries = Object.entries(value)
    .filter(([k, v]) => !skip.has(k) && !isEmpty(v))
    .sort((a, b) => fieldRank(a[0]) - fieldRank(b[0]));
  if (entries.length === 0) return null;

  return (
    <div className="space-y-2.5">
      {entries.map(([k, v]) =>
        PROSE_KEYS.has(k) && typeof v === "string" ? (
          <div key={k} className="space-y-1">
            <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
              {humanize(k)}
            </p>
            <Prose text={v} />
          </div>
        ) : (
          <Field key={k} label={humanize(k)} value={v} />
        ),
      )}
    </div>
  );
}

/** One numbered item card — the primary unit of visual separation. */
function ItemCard({ item, position }: { item: Json; position: number }) {
  const obj = isPlainObject(item) ? item : null;
  const { title, usedKey } = obj ? pickTitle(obj) : { title: null, usedKey: null };
  const number = obj && typeof obj.index === "number" ? obj.index : position;

  return (
    <article className="rounded-lg border border-border bg-background/50 p-3">
      <header className="mb-2 flex items-start justify-between gap-2 border-b border-border/70 pb-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/15 text-[10px] font-semibold text-primary">
            {number}
          </span>
          <h4 className="min-w-0 truncate text-sm font-semibold text-foreground">
            {title ?? `Item ${number}`}
          </h4>
        </div>
        <CopyButton getText={() => toPlainText(item)} size="icon" variant="ghost" />
      </header>
      <ObjectFields value={item} skipKeys={usedKey ? [usedKey] : []} />
    </article>
  );
}

/** A group of item cards under a shared section heading. */
function ItemsSection({ label, items }: { label: string; items: unknown[] }) {
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="text-[11px] font-semibold uppercase tracking-wider text-primary">{label}</h3>
        <span className="text-[10px] text-muted-foreground">{items.length}</span>
        <div className="h-px flex-1 bg-border" />
      </div>
      <div className="space-y-2.5">
        {items.map((item, i) => (
          <ItemCard key={i} item={item} position={i + 1} />
        ))}
      </div>
    </section>
  );
}

export function StructuredAssetView({ content }: { content: unknown }) {
  if (!isPlainObject(content)) return null;

  const entries = Object.entries(content).filter(([k, v]) => !HIDDEN_KEYS.has(k) && !isEmpty(v));
  if (entries.length === 0) return null;

  const scalars = entries.filter(([, v]) => !Array.isArray(v) || v.every((e) => typeof e === "string"));
  const objects = entries.filter(([, v]) => isPlainObject(v));
  const itemGroups = entries.filter(
    ([, v]) => Array.isArray(v) && v.length > 0 && v.some((e) => isPlainObject(e)),
  );
  const scalarOnly = scalars.filter(([k]) => !objects.some(([ok]) => ok === k));

  return (
    <div className="space-y-4">
      {scalarOnly.length > 0 && (
        <div className="space-y-2.5">
          {scalarOnly.map(([k, v]) =>
            PROSE_KEYS.has(k) && typeof v === "string" ? (
              <div key={k} className="space-y-1">
                <p className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">
                  {humanize(k)}
                </p>
                <Prose text={v} />
              </div>
            ) : (
              <Field key={k} label={humanize(k)} value={v} />
            ),
          )}
        </div>
      )}

      {objects.map(([k, v]) => (
        <section key={k} className="space-y-2">
          <div className="flex items-center gap-2">
            <h3 className="text-[11px] font-semibold uppercase tracking-wider text-primary">{humanize(k)}</h3>
            <div className="h-px flex-1 bg-border" />
          </div>
          <div className="rounded-lg border border-border bg-background/50 p-3">
            <ObjectFields value={v} />
          </div>
        </section>
      ))}

      {itemGroups.map(([k, v]) => (
        <ItemsSection key={k} label={humanize(k)} items={v as unknown[]} />
      ))}
    </div>
  );
}
