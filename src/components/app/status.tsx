// What a page shows while its data loads, or when loading it failed.
import { Loader2, TriangleAlert } from "lucide-react";

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div role="status" className="flex items-center gap-2 px-4 py-6 text-sm text-muted-foreground">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
      {label}…
    </div>
  );
}

export function QueryError({ error }: { error: Error }) {
  return (
    <div role="alert" className="flex items-start gap-2 px-4 py-6 text-sm">
      <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-destructive-text" aria-hidden />
      <div>
        <p className="font-medium">This didn't load.</p>
        <p className="text-muted-foreground">{error.message}</p>
      </div>
    </div>
  );
}
