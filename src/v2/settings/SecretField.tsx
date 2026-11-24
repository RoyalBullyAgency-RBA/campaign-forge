import { useEffect, useId, type RefObject } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/v2/components/States";

type Props = {
  label: string;
  /** The form reads the text from here when it's used, and keeps no copy. */
  input: RefObject<HTMLInputElement>;
  /** Whether anything is typed, never what. */
  onFilled: (filled: boolean) => void;
  error?: string | null;
  autoFocus?: boolean;
};

/**
 * A password or key. Its text stays in the input: no React state, no name that a form could send,
 * and it's emptied when the page is left. "one-time-code" is a masked input that browsers neither
 * fill in nor offer to save; the data attributes say the same to password managers.
 */
export function SecretField({ label, input, onFilled, error, autoFocus }: Props) {
  const id = useId();

  useEffect(() => {
    const element = input.current;
    const clear = () => {
      if (element) element.value = "";
    };
    const leavePage = () => {
      clear();
      onFilled(false);
    };
    window.addEventListener("pagehide", leavePage);
    return () => {
      window.removeEventListener("pagehide", leavePage);
      clear();
    };
  }, [input, onFilled]);

  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div>
        <Input
          ref={input}
          id={id}
          type="password"
          autoComplete="one-time-code"
          autoCapitalize="none"
          spellCheck={false}
          data-1p-ignore=""
          data-lpignore="true"
          data-bwignore=""
          autoFocus={autoFocus}
          onInput={(event) => onFilled(event.currentTarget.value !== "")}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      </div>
    </div>
  );
}
