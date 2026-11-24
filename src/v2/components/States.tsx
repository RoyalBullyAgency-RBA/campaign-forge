import type { ReactNode } from "react";
import { CircleAlert, Info } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function Loading({ what = "Loading" }: { what?: string }) {
  return (
    <p role="status" className="py-6 text-sm text-muted-foreground">
      {what}…
    </p>
  );
}

/** A failure, in its own words. `onRetry` adds a Try again button. */
export function ErrorMessage({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-destructive/60 bg-destructive/10 px-3 py-2.5 text-sm"
    >
      <CircleAlert aria-hidden className="h-4 w-4 shrink-0 text-destructive" />
      <span className="min-w-0 flex-1 basis-48 break-words">
        {error instanceof Error ? error.message : "Something went wrong. Try again."}
      </span>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

/** A message beside a field. Give it the id the input's aria-describedby names. */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <p id={id} className="mt-1.5 text-sm text-red-400">
      {children}
    </p>
  );
}

/** A whole area with nothing in it yet: say what goes here and give the way to add it. */
export function EmptyState({
  title,
  children,
  action,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="rounded-md border border-dashed px-5 py-8">
      <h2 className="text-base font-semibold">{title}</h2>
      {children && <div className="mt-1 max-w-prose text-sm text-muted-foreground">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/** A field with nothing in it. */
export function NotAdded() {
  return <span className="text-sm italic text-muted-foreground">Not added</span>;
}

const TONES = {
  good: "bg-success",
  missing: "border border-muted-foreground",
  warning: "bg-warning",
};

/** A short state with a dot. The words carry the meaning; the dot only helps scanning. */
export function Status({ tone, children }: { tone: keyof typeof TONES; children: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span aria-hidden className={cn("h-2 w-2 shrink-0 rounded-full", TONES[tone])} />
      {children}
    </span>
  );
}

/** Says that what's on this page shows how it will work and isn't saved. */
export function PreviewOnly({ children }: { children?: ReactNode }) {
  return (
    <p className="flex gap-2.5 rounded-md bg-secondary px-3 py-2.5 text-sm text-secondary-foreground">
      <Info aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
      <span className="min-w-0">
        Preview only: this shows how it will work and saves nothing. {children}
      </span>
    </p>
  );
}

/** Marks Own phone and Own email. */
export function NeverDisplayedMark({ children }: { children: ReactNode }) {
  return (
    <span className="inline-flex whitespace-nowrap rounded-sm border border-warning/60 px-1.5 py-px text-xs font-medium text-warning">
      {children}
    </span>
  );
}
