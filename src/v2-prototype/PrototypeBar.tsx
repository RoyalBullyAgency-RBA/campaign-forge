// PROTOTYPE, throwaway. Floating bar: who you're viewing as, a reset, and what the real app would have done.
import { useState } from "react";
import { FlaskConical, RotateCcw, ScrollText, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useStore, type ViewAs } from "./store";

const VIEWS: ViewAs[] = ["Owner", "Admin", "Member", "Not staff"];

export function PrototypeBar() {
  const { viewAs, setViewAs, reset, log } = useStore();
  const [open, setOpen] = useState(false);

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-2 px-4">
      {open && (
        <div className="pointer-events-auto w-full max-w-2xl rounded-xl border border-border bg-card shadow-2xl">
          <div className="flex items-center justify-between border-b border-border px-4 py-2">
            <p className="text-sm font-medium">What the real app would have done</p>
            <button onClick={() => setOpen(false)} aria-label="Close" className="text-muted-foreground hover:text-foreground">
              <X className="h-4 w-4" />
            </button>
          </div>
          <div className="max-h-64 overflow-y-auto p-2 font-mono text-xs">
            {log.length === 0 ? (
              <p className="px-2 py-3 text-muted-foreground">Nothing yet. Create, edit or delete something.</p>
            ) : (
              log.map((l) => (
                <p key={l.id} className="flex gap-3 rounded px-2 py-1 hover:bg-accent">
                  <span className="shrink-0 text-muted-foreground">{l.at}</span>
                  <span>{l.text}</span>
                </p>
              ))
            )}
          </div>
        </div>
      )}
      <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-full border border-warning/40 bg-card/95 px-3 py-1.5 shadow-xl backdrop-blur">
        <span className="flex items-center gap-1.5 text-xs font-semibold text-warning">
          <FlaskConical className="h-3.5 w-3.5" /> Prototype · fake data · nothing is saved
        </span>
        <span className="mx-1 h-4 w-px bg-border" />
        <span className="text-xs text-muted-foreground">View as</span>
        <div className="flex rounded-full bg-secondary p-0.5">
          {VIEWS.map((v) => (
            <button
              key={v}
              onClick={() => setViewAs(v)}
              className={cn(
                "rounded-full px-2.5 py-0.5 text-xs font-medium",
                viewAs === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {v}
            </button>
          ))}
        </div>
        <Button size="sm" variant="ghost" className="h-7 rounded-full px-2.5 text-xs" onClick={() => setOpen((o) => !o)}>
          <ScrollText className="mr-1 h-3.5 w-3.5" /> Log{log.length ? ` (${log.length})` : ""}
        </Button>
        <Button size="sm" variant="ghost" className="h-7 rounded-full px-2.5 text-xs" onClick={reset}>
          <RotateCcw className="mr-1 h-3.5 w-3.5" /> Reset
        </Button>
      </div>
    </div>
  );
}
