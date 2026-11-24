import { useId, type ComponentProps } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FieldError } from "@/v2/components/States";

type Props = Omit<ComponentProps<typeof Input>, "value" | "onChange" | "ref"> & {
  label: string;
  value: string;
  onValue: (value: string) => void;
  error?: string | null;
};

/** A label, its text input, and what's wrong with it. Password managers are told to leave it. */
export function Field({ label, value, onValue, error, ...input }: Props) {
  const id = useId();
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={id}>{label}</Label>
      <div>
        <Input
          autoComplete="off"
          data-1p-ignore=""
          data-lpignore="true"
          data-bwignore=""
          {...input}
          id={id}
          value={value}
          onChange={(event) => onValue(event.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-error` : undefined}
        />
        {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      </div>
    </div>
  );
}
