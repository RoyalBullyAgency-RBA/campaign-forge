// PROTOTYPE, throwaway. Small shared pieces for the v2 mock.
import { useRef, type ReactNode } from "react";
import { NavLink } from "react-router-dom";
import { Check, CircleAlert, ImagePlus, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { newId, type Client, type Photo, type Unsure } from "./data";

export function timeAgo(iso: string) {
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.round(ms / 60000);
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

// Readable text on top of a client's own color.
export function inkOn(hex: string) {
  if (!isHex(hex)) return "#ffffff";
  const n = parseInt(normHex(hex).slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return lum > 0.4 ? "#18201C" : "#ffffff";
}

export function mainColor(c: Client) {
  const v = c.brand.colors[0]?.value;
  return v && isHex(v) ? normHex(v) : null;
}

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

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4 pb-6">
      <div className="min-w-0">
        <h1 className="cf2-wide text-[1.625rem] font-bold leading-tight">{title}</h1>
        {description && <p className="mt-1.5 max-w-[62ch] text-muted-foreground">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
    </div>
  );
}

export type SideNavItem = { key: string; label: string; to: string; hint?: ReactNode };

// The same layout for agency Settings and a client's Profile: a list of sections on the left, one shown at a time.
export function SectionLayout({ items, children }: { items: SideNavItem[]; children: ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)] xl:gap-10">
      <nav aria-label="Sections" className="flex gap-1 overflow-x-auto lg:sticky lg:top-6 lg:flex-col lg:self-start lg:overflow-visible">
        {items.map((it) => (
          <NavLink
            key={it.key}
            to={it.to}
            className={({ isActive }) =>
              cn(
                "flex shrink-0 items-center justify-between gap-3 rounded-md border px-3 py-2.5 text-[0.9375rem] outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                isActive ? "border-border bg-card font-semibold text-foreground" : "border-transparent text-muted-foreground hover:bg-card/60 hover:text-foreground",
              )
            }
          >
            <span>{it.label}</span>
            {it.hint}
          </NavLink>
        ))}
      </nav>
      <div className="min-w-0 max-w-[54rem]">{children}</div>
    </div>
  );
}

export function Panel({
  title,
  description,
  actions,
  children,
  footer,
  className,
  editing,
}: {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  editing?: boolean;
}) {
  return (
    <section className={cn("rounded-[10px] border bg-card", editing && "border-primary/50 shadow-[0_0_0_3px_hsl(var(--primary)/0.12)]", className)}>
      {(title || actions) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b px-6 py-4">
          <div className="min-w-0">
            {title && <h2 className="text-lg font-semibold leading-snug">{title}</h2>}
            {description && <p className="mt-0.5 max-w-[60ch] text-sm text-muted-foreground">{description}</p>}
          </div>
          {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
        </header>
      )}
      <div className="px-6 py-5">{children}</div>
      {footer && <footer className="flex flex-wrap items-center justify-end gap-2 border-t bg-muted/40 px-6 py-3">{footer}</footer>}
    </section>
  );
}

// Status in a section list: a green check when done, "Needed" when a required part is empty, "Optional" otherwise,
// and an orange count of facts to check.
export function StatusHint({ needed, toCheck, optional }: { needed?: number; toCheck?: number; optional?: boolean }) {
  return (
    <span className="flex items-center gap-2 text-xs font-normal">
      {!!toCheck && (
        <span className="flex items-center gap-0.5 font-medium text-warning" title={`${toCheck} to check`}>
          <CircleAlert className="h-3.5 w-3.5" aria-hidden />
          <span className="cf2-tnum">{toCheck}</span>
          <span className="sr-only">to check</span>
        </span>
      )}
      {optional ? (
        <span className="text-muted-foreground">Optional</span>
      ) : needed === 0 ? (
        <Check className="h-4 w-4 text-success" aria-label="Done" />
      ) : (
        <span className="text-foreground">{needed} needed</span>
      )}
    </span>
  );
}

// A fact marked "not sure": a small orange marker; click it for the note and where it came from.
export function UnsureMark({ unsure }: { unsure: Unsure }) {
  return (
    <Popover>
      <PopoverTrigger
        className="inline-flex items-center gap-1 rounded px-1 py-0.5 text-xs font-medium text-warning outline-none hover:bg-warning/10 focus-visible:ring-2 focus-visible:ring-ring"
        aria-label="Not sure. Show why"
      >
        <CircleAlert className="h-3.5 w-3.5" aria-hidden />
        Check
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 text-sm">
        <p className="text-xs text-muted-foreground">Marked not sure</p>
        <p className="mt-1 font-medium">{unsure.note || "No note added."}</p>
        <p className="mt-2 text-muted-foreground">
          Source: <span className="text-foreground">{unsure.source || "not given"}</span>
        </p>
      </PopoverContent>
    </Popover>
  );
}

export function PhotoTile({ name, previewUrl, onRemove, size = "md" }: { name: string; previewUrl?: string; onRemove?: () => void; size?: "sm" | "md" }) {
  return (
    <figure className={cn("group relative shrink-0 overflow-hidden rounded-md border bg-muted", size === "sm" ? "h-16 w-16" : "h-24 w-24")} title={name}>
      {previewUrl ? <img src={previewUrl} alt={name} className="h-full w-full object-cover" /> : <div className="cf2-hatch h-full w-full" aria-hidden />}
      {!previewUrl && size === "md" && <figcaption className="absolute inset-x-0 bottom-0 truncate bg-white/90 px-1.5 py-0.5 text-xs text-muted-foreground">{name}</figcaption>}
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          className="absolute right-1 top-1 inline-flex h-6 w-6 items-center justify-center rounded bg-white/95 text-foreground shadow-sm outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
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
    <div className="flex flex-wrap gap-2.5">
      {photos.map((p) => (
        <PhotoTile key={p.id} name={p.name} previewUrl={p.previewUrl} onRemove={() => onChange(photos.filter((x) => x.id !== p.id))} />
      ))}
      <button
        type="button"
        onClick={() => input.current?.click()}
        className="flex h-24 w-24 flex-col items-center justify-center gap-1 rounded-md border border-dashed border-input text-sm text-primary outline-none hover:border-primary hover:bg-primary/5 focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ImagePlus className="h-5 w-5" aria-hidden />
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

export function Hint({ children, className }: { children: ReactNode; className?: string }) {
  return <p className={cn("text-sm text-muted-foreground", className)}>{children}</p>;
}
