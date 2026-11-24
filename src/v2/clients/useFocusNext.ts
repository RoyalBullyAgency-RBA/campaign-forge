import { useEffect, useRef } from "react";

/** Focuses the element with an id once the change that brings it has been drawn. */
export function useFocusNext() {
  const next = useRef<string | null>(null);
  useEffect(() => {
    if (!next.current) return;
    document.getElementById(next.current)?.focus();
    next.current = null;
  });
  return (id: string) => {
    next.current = id;
  };
}
