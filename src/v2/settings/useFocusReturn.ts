import { useEffect, useRef } from "react";

/** A ref for the button that opens a form: closing the form gives it the keyboard back. */
export function useFocusReturn(editing: boolean) {
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  useEffect(() => {
    // Unless the keyboard already went to something else, such as another form.
    if (wasEditing.current && !editing && document.activeElement === document.body) {
      opener.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);
  return opener;
}
