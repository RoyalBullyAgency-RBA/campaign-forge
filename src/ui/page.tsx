// The parts every page of the app is laid out with, one size each: a page's title, its sections,
// a card of rows, and the list of sections beside them.
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";
import type { FileRouteTypes } from "@/routeTree.gen";

/** A field's or a section's few words of help. */
export const HELP = "text-[0.8125rem] leading-5 text-muted-foreground";

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** The page's own buttons, on the right. */
  actions?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 pb-6">
      <div className="min-w-0">
        <h1 className="text-xl font-semibold leading-7 tracking-tight">{title}</h1>
        {description && <p className={cn(HELP, "mt-0.5 max-w-[70ch]")}>{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 gap-2">{actions}</div>}
    </div>
  );
}

/**
 * A section of a page: its heading and few words above a card of rows, the section's own buttons
 * beside its heading, and the card's buttons below it.
 */
export function Panel({
  title,
  description,
  actions,
  footer,
  danger,
  children,
}: {
  title: string;
  description?: ReactNode;
  /** The section's own buttons, on the right of its heading: Edit, or Cancel and Save. */
  actions?: ReactNode;
  footer?: ReactNode;
  /** What it holds can't be undone, as deleting a client: its card is edged in red. */
  danger?: boolean;
  children: ReactNode;
}) {
  return (
    <section>
      <header className="mb-3 flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
        <div className="min-w-0">
          <h2 className="text-base font-semibold leading-6">{title}</h2>
          {description && <p className={cn(HELP, "max-w-[70ch]")}>{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </header>
      <div
        className={cn("overflow-hidden rounded-lg border bg-card", danger && "border-red-500/50")}
      >
        {children}
        {footer && <div className="flex justify-end gap-2 border-t px-4 py-3">{footer}</div>}
      </div>
    </section>
  );
}

/** One row of a card: what it is on the left, its value or control on the right. */
export function SettingRow({
  label,
  description,
  htmlFor,
  children,
}: {
  label: ReactNode;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="grid gap-x-6 gap-y-2 border-b px-4 py-3 last:border-b-0 md:grid-cols-[minmax(10rem,15rem)_minmax(0,1fr)]">
      <div className="min-w-0">
        {htmlFor ? (
          <label htmlFor={htmlFor} className="text-sm font-medium leading-6">
            {label}
          </label>
        ) : (
          <p className="text-sm font-medium leading-6">{label}</p>
        )}
        {description && <p className={HELP}>{description}</p>}
      </div>
      <div className="flex min-w-0 justify-start self-center md:justify-end">{children}</div>
    </div>
  );
}

export type SectionItem = { label: string; to: FileRouteTypes["to"] };

/** A page of sections, one shown at a time, with the list of them beside it. */
export function SectionLayout({ items, children }: { items: SectionItem[]; children: ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[14rem_minmax(0,1fr)] xl:gap-8">
      <nav
        aria-label="Sections"
        className="flex gap-1 overflow-x-auto lg:sticky lg:top-[6rem] lg:flex-col lg:gap-0.5 lg:self-start lg:overflow-visible"
      >
        {items.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            className="flex h-8 shrink-0 items-center rounded-md px-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring"
            activeProps={{ className: "bg-accent font-medium text-accent-foreground" }}
            inactiveProps={{
              className: "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
            }}
          >
            {item.label}
          </Link>
        ))}
      </nav>
      <div className="min-w-0 max-w-[56rem] space-y-8">{children}</div>
    </div>
  );
}
