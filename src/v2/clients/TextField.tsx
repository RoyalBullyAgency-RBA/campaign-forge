import { useId, type ComponentProps, type ReactNode } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { FieldError, NeverDisplayedMark } from "@/v2/components/States";
import { NEVER_DISPLAYED } from "@/v2/data";

type Props = Omit<ComponentProps<typeof Input>, "id" | "onChange" | "value"> & {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  help?: string;
  neverDisplayed?: boolean;
  /** More than one line to type in. */
  long?: boolean;
  error?: string;
};

/** A labelled input with its explanation and its problem beside it. */
export function TextField({
  id,
  label,
  value,
  onChange,
  help,
  neverDisplayed,
  long,
  error,
  ...input
}: Props) {
  const control = {
    id,
    value,
    autoComplete: "off",
    "aria-invalid": !!error,
    "aria-describedby":
      [neverDisplayed && `${id}-mark`, help && `${id}-help`, error && `${id}-error`]
        .filter(Boolean)
        .join(" ") || undefined,
  };
  return (
    <div className="grid min-w-0 grid-cols-1 gap-2">
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        <Label htmlFor={id}>{label}</Label>
        {neverDisplayed && (
          <span id={`${id}-mark`} className="inline-flex">
            <NeverDisplayedMark>{NEVER_DISPLAYED}</NeverDisplayedMark>
          </span>
        )}
      </div>
      {help && (
        <p id={`${id}-help`} className="-mt-1 text-sm text-muted-foreground">
          {help}
        </p>
      )}
      <div className="min-w-0">
        {long ? (
          <Textarea
            {...control}
            rows={14}
            className="text-base md:text-sm"
            onChange={(event) => onChange(event.target.value)}
          />
        ) : (
          <Input {...input} {...control} onChange={(event) => onChange(event.target.value)} />
        )}
        {error && <FieldError id={`${id}-error`}>{error}</FieldError>}
      </div>
    </div>
  );
}

/** A labelled field made of several inputs. */
export function FieldGroup({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div
      role="group"
      aria-labelledby={`${id}-label`}
      aria-describedby={help ? `${id}-help` : undefined}
      className="grid min-w-0 grid-cols-1 gap-2"
    >
      <span id={`${id}-label`} className="text-sm font-medium leading-none">
        {label}
      </span>
      {help && (
        <p id={`${id}-help`} className="-mt-1 text-sm text-muted-foreground">
          {help}
        </p>
      )}
      {children}
    </div>
  );
}
