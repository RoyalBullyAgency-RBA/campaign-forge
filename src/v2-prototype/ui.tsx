// PROTOTYPE, throwaway. Small shared pieces for the v2 mock.
import { useRef, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import * as TooltipPrimitive from "@radix-ui/react-tooltip";
import { Check, CircleAlert, Image as ImageIcon, ImagePlus, Info, TriangleAlert, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { newId, type Photo, type Unsure } from "./data";

export function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  // Whole minutes gone by, so "just now" is under a minute.
  const min = Math.floor(ms / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 24) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = Math.round(h / 24);
  if (d < 7) return d === 1 ? "yesterday" : `${d} days ago`;
  return `on ${shortDate(iso)}`;
}

export function shortDate(iso: string) {
  return new Date(iso.length === 10 ? `${iso}T12:00:00` : iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase())
      .join("") || "?"
  );
}

export const isHex = (v: string) => /^#?[0-9a-f]{6}$/i.test(v.trim());
export const normHex = (v: string) => (v.trim().startsWith("#") ? v.trim() : `#${v.trim()}`).toUpperCase();

// Mock audio: the browser's own speech, standing in for an ElevenLabs preview or text-to-speech call.
export function speak(text: string, opts: { gender?: string } = {}) {
  const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined;
  if (!synth) return;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.98;
  u.pitch = opts.gender === "female" ? 1.15 : 0.9;
  synth.speak(u);
}

// ---- Type and layout scale, one level each ----
// Page title: text-xl semibold. Section heading: text-base semibold. Row label: text-sm medium.
// Description: 13px muted. Spacing: rows px-4 py-3, heading to card 3, between sections 8.

export const DESC = "text-[0.8125rem] leading-5 text-muted-foreground";

export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn(DESC, className)}>{children}</p>;
}

export function PageHeader({ title, description, actions, leading }: { title: ReactNode; description?: ReactNode; actions?: ReactNode; leading?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 pb-6">
      <div className="flex min-w-0 items-start gap-3">
        {leading}
        <div className="min-w-0">
          <h1 className="text-xl font-semibold leading-7 tracking-tight">{title}</h1>
          {description && <div className={cn(DESC, "mt-0.5 max-w-[70ch]")}>{description}</div>}
        </div>
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export type SideNavItem = { key: string; label: string; to: string; hint?: ReactNode };

// The same layout for agency Settings and a client's Profile: a list of sections on the left, one shown at a time.
export function SectionLayout({ items, children }: { items: SideNavItem[]; children: ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8">
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto lg:sticky lg:top-[calc(var(--sticky-top,0px)+1.5rem)] lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible">
        {items.map((it) => (
          <NavLink
            key={it.key}
            to={it.to}
            className={({ isActive }) =>
              cn(
                "flex h-8 shrink-0 items-center justify-between gap-3 rounded-md px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                isActive ? "bg-accent font-medium text-accent-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
              )
            }
          >
            <span>{it.label}</span>
            {it.hint}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0 max-w-[56rem]">{children}</div>
    </div>
  );
}

// A section: heading and description above, then its content (usually a Card).
export function Section({
  title,
  description,
  actions,
  children,
  className,
  sticky,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  // While editing: the heading, with its Save and Cancel, sticks to the top of the profile's scroll area.
  sticky?: boolean;
}) {
  return (
    <section className={className}>
      {(title || actions) && (
        <header className={cn("mb-3 flex flex-wrap items-end justify-between gap-3", sticky && "sticky top-[var(--sticky-top,0px)] z-10 mb-0 bg-background pb-3")}>
          <div className="min-w-0">
            {title && <h2 className="text-base font-semibold leading-6">{title}</h2>}
            {description && <p className={cn(DESC, "max-w-[70ch]")}>{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

// A bordered card. Rows inside carry their own padding; `padded` is for free-form content.
export function Card({
  children,
  header,
  footer,
  editing,
  padded,
  className,
}: {
  children: ReactNode;
  header?: ReactNode;
  footer?: ReactNode;
  editing?: boolean;
  padded?: boolean;
  className?: string;
}) {
  // overflow-clip, not overflow-hidden, so an editing card's header can stick inside the profile's scroll area.
  return (
    <div className={cn("overflow-clip rounded-lg border bg-card text-card-foreground", editing && "border-foreground/30", className)}>
      {header && <div className={cn("flex flex-wrap items-center justify-between gap-3 border-b px-4 py-3", editing && "sticky top-[var(--sticky-top,0px)] z-10 bg-card")}>{header}</div>}
      <div className={cn(padded && "p-4")}>{children}</div>
      {footer && <div className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/40 px-4 py-3">{footer}</div>}
    </div>
  );
}

// The usual pairing: a section heading above one card.
export function Panel({
  title,
  description,
  actions,
  children,
  footer,
  className,
  editing,
  padded,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  editing?: boolean;
  padded?: boolean;
}) {
  return (
    <Section title={title} description={description} actions={actions} className={className} sticky={editing}>
      <Card footer={footer} editing={editing} padded={padded}>
        {children}
      </Card>
    </Section>
  );
}

// One settings row: label and short description on the left, the value or control on the right, a hairline between rows.
export function SettingRow({
  label,
  description,
  htmlFor,
  children,
  end,
  badge,
}: {
  label: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  children?: ReactNode;
  end?: boolean;
  badge?: ReactNode;
}) {
  const Lbl = htmlFor ? "label" : "p";
  return (
    <div className="grid gap-x-6 gap-y-2 border-b px-4 py-3 last:border-b-0 md:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)]">
      <div className="min-w-0">
        <Lbl htmlFor={htmlFor} className="text-sm font-medium leading-6">
          {label}
          {badge && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{badge}</span>}
        </Lbl>
        {description && <p className={DESC}>{description}</p>}
      </div>
      <div className={cn("min-w-0", end ? "flex justify-start self-center md:justify-end" : "self-start md:pt-0.5")}>{children}</div>
    </div>
  );
}

// A status tag: the same shape everywhere (client header, profile section list). Amber for "needs" and "not sure".
export function Tag({ children, tone = "neutral", icon: Icon, className }: { children: ReactNode; tone?: "neutral" | "warning"; icon?: typeof Check; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-2 text-xs font-medium",
        tone === "warning" ? "border-warning/40 bg-warning/10 text-warning" : "bg-muted/60 text-muted-foreground",
        className,
      )}
    >
      {Icon && <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />}
      {children}
    </span>
  );
}

// "Needs a phone", "Needs a name", or both, short enough for a tag.
export function needsLabel(missing: string[]) {
  if (missing.length > 1) return "Needs name and phone";
  return missing[0] === "phone" ? "Needs a phone" : "Needs a name";
}

// Status tags for a section or a client: done, optional or what's missing, then how many entries are marked not sure.
export function StatusTags({ missing, unsure, optional }: { missing?: string[]; unsure?: number; optional?: boolean }) {
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {optional ? (
        <Tag>Optional</Tag>
      ) : missing && missing.length > 0 ? (
        <Tag tone="warning" icon={TriangleAlert}>
          {needsLabel(missing)}
        </Tag>
      ) : (
        <Tag icon={Check}>Done</Tag>
      )}
      {!!unsure && (
        <Tag tone="warning" icon={CircleAlert}>
          {unsure} not sure
        </Tag>
      )}
    </span>
  );
}

// A read-only value in a contained field, the same height as an input, so it doesn't float in the row.
// `unsure` swaps the border for amber; the owner puts an UnsureMark at the box's right end.
export function ValueBox({ children, empty, unsure, className, title }: { children: ReactNode; empty?: boolean; unsure?: boolean; className?: string; title?: string }) {
  return (
    <div
      title={title}
      className={cn(
        "flex min-h-9 w-full min-w-0 items-center gap-2 rounded-md border px-3 py-1.5 text-sm",
        empty ? "border-dashed text-muted-foreground" : "bg-muted/40",
        unsure && "border-warning/70",
        className,
      )}
    >
      {children}
    </div>
  );
}

// A small neutral badge, or amber for "not sure".
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: "neutral" | "warning" }) {
  return (
    <span
      className={cn(
        "inline-flex h-5 shrink-0 items-center gap-1 whitespace-nowrap rounded-md border px-1.5 text-xs font-medium",
        tone === "warning" ? "border-warning/40 text-warning" : "bg-muted/60 text-foreground",
      )}
    >
      {children}
    </span>
  );
}

// A hover (or focus) tooltip that opens after 150ms and only fades in: no slide, no zoom. Portalled, so cards don't clip it.
export function Tip({ label, children, side = "top" }: { label: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <TooltipPrimitive.Provider delayDuration={150} skipDelayDuration={100}>
      <TooltipPrimitive.Root>
        <TooltipPrimitive.Trigger asChild>{children}</TooltipPrimitive.Trigger>
        <TooltipPrimitive.Portal>
          <TooltipPrimitive.Content
            side={side}
            sideOffset={6}
            collisionPadding={8}
            className="z-50 max-w-xs rounded-md border bg-popover px-3 py-2 text-sm text-popover-foreground shadow-md animate-in fade-in-0 duration-100"
          >
            {label}
          </TooltipPrimitive.Content>
        </TooltipPrimitive.Portal>
      </TooltipPrimitive.Root>
    </TooltipPrimitive.Provider>
  );
}

function UnsureNote({ unsure }: { unsure: Unsure }) {
  return (
    <span className="block">
      <span className="block text-xs font-medium text-warning">Not sure</span>
      <span className="mt-1 block font-medium">{unsure.note || "No note added."}</span>
      <span className="mt-1 block text-muted-foreground">
        Source: <span className="text-foreground">{unsure.source || "not given"}</span>
      </span>
    </span>
  );
}

// The amber "i" at the end of a not-sure box. It's only a marker; hovering anywhere on the box shows the note.
export function UnsureMark() {
  return <Info className="h-4 w-4 shrink-0 text-warning" aria-hidden />;
}

// Wraps a value's box: when the fact is marked not sure, hovering or focusing the whole box shows the note and source.
export function UnsureHover({ unsure, children, className }: { unsure?: Unsure; children: ReactNode; className?: string }) {
  if (!unsure) return <>{children}</>;
  return (
    <Tip label={<UnsureNote unsure={unsure} />}>
      <div
        tabIndex={0}
        className={cn("cursor-default rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}
        aria-label={`Not sure: ${unsure.note || "no note"}. Source: ${unsure.source || "not given"}`}
      >
        {children}
      </div>
    </Tip>
  );
}

export function PhotoTile({ name, previewUrl, onRemove, size = "md" }: { name: string; previewUrl?: string; onRemove?: () => void; size?: "sm" | "md" }) {
  return (
    <figure className={cn("group relative shrink-0 overflow-hidden rounded-md border bg-muted", size === "sm" ? "h-14 w-14" : "h-20 w-20")} title={name}>
      {previewUrl ? (
        <img src={previewUrl} alt={name} className="h-full w-full object-cover" />
      ) : (
        <div className={cn("flex h-full w-full items-center justify-center text-muted-foreground", size === "md" && "pb-4")} aria-hidden>
          <ImageIcon className="h-5 w-5" />
        </div>
      )}
      {!previewUrl && size === "md" && <figcaption className="absolute inset-x-0 bottom-0 truncate px-1.5 py-0.5 text-xs text-muted-foreground">{name}</figcaption>}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded border bg-background text-foreground outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={`Remove ${name}`}
          title="Remove"
        >
          <X className="h-3.5 w-3.5" aria-hidden />
        </button>
      )}
    </figure>
  );
}

// A row of photos you can add to (several at once) and remove from. Picked files stay in this tab.
export function PhotoEditor({ photos, onChange, label }: { photos: Photo[]; onChange: (p: Photo[]) => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <div className="flex flex-wrap gap-2">
      {photos.map((p) => (
        <PhotoTile key={p.id} name={p.name} previewUrl={p.previewUrl} onRemove={() => onChange(photos.filter((x) => x.id !== p.id))} />
      ))}
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-md border border-dashed text-xs text-muted-foreground outline-none hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ImagePlus className="h-4 w-4" aria-hidden />
        Add photos
      </button>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="sr-only"
        aria-label={label}
        onChange={(ev) => {
          const files = Array.from(ev.target.files ?? []);
          onChange([...photos, ...files.map((f) => ({ id: newId("ph"), name: f.name, previewUrl: URL.createObjectURL(f) }))]);
          ev.target.value = "";
        }}
      />
    </div>
  );
}

