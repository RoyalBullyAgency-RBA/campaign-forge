import type { ReactNode } from "react";

/** What happened. Always on the page, so a screen reader hears it change. */
export function Result({ children }: { children?: ReactNode }) {
  return (
    <p role="status" className="break-words text-sm">
      {children}
    </p>
  );
}
