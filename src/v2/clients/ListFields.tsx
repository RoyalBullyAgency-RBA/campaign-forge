import type { KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FieldError } from "@/v2/components/States";
import { colorProblem, newFacadePhone, type FacadePhone, type Field } from "@/v2/data";
import { FieldGroup, TextField } from "./TextField";
import { useFocusNext } from "./useFocusNext";

type ListProps<T> = {
  id: string;
  field: Field;
  value: T[];
  onChange: (value: T[]) => void;
};

const replaced = <T,>(items: T[], at: number, item: T) =>
  items.map((each, index) => (index === at ? item : each));
const without = <T,>(items: T[], at: number) => items.filter((_, index) => index !== at);

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="shrink-0 text-muted-foreground"
    >
      <X aria-hidden />
    </Button>
  );
}

function AddButton({ id, what, onClick }: { id: string; what: string; onClick: () => void }) {
  return (
    <Button id={id} type="button" variant="outline" onClick={onClick} className="justify-self-start">
      <Plus aria-hidden />
      Add {what}
    </Button>
  );
}

type TextListProps = ListProps<string> & {
  /** One of them, such as "service". */
  one: string;
  swatches?: boolean;
  problem: (index: number) => string | undefined;
  onLeave: (index: number) => void;
};

/** A list of short texts, a row each. Enter adds a row below. */
export function TextListField(props: TextListProps) {
  const { id, field, value, onChange, one, swatches, problem, onLeave } = props;
  const focusNext = useFocusNext();
  const name = one[0].toUpperCase() + one.slice(1);
  const rowId = (index: number) => `${id}-${index}`;

  const set = (index: number, text: string) => onChange(replaced(value, index, text));
  const add = (index: number) => {
    onChange([...value.slice(0, index), "", ...value.slice(index)]);
    focusNext(rowId(index));
  };
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
    event.preventDefault();
    add(index + 1);
  };

  return (
    <FieldGroup label={field.label} help={field.help}>
      {value.map((text, index) => {
        const error = problem(index);
        return (
          <div key={index} className="min-w-0">
            <div className="flex min-w-0 items-center gap-2">
              {swatches && (
                <Swatch
                  label={`Pick ${one} ${index + 1}`}
                  color={text}
                  onPick={(picked) => set(index, picked.toUpperCase())}
                />
              )}
              <Input
                id={rowId(index)}
                value={text}
                autoComplete="off"
                aria-label={`${name} ${index + 1}`}
                aria-invalid={!!error}
                aria-describedby={error ? `${rowId(index)}-error` : undefined}
                placeholder={swatches ? "#1A2B3C" : undefined}
                className={swatches ? "max-w-40" : undefined}
                onChange={(event) => set(index, event.target.value)}
                onBlur={() => onLeave(index)}
                onKeyDown={(event) => onKeyDown(event, index)}
              />
              <RemoveButton
                label={`Remove ${one} ${index + 1}`}
                onClick={() => {
                  onChange(without(value, index));
                  focusNext(`${id}-add`);
                }}
              />
            </div>
            {error && <FieldError id={`${rowId(index)}-error`}>{error}</FieldError>}
          </div>
        );
      })}
      <AddButton id={`${id}-add`} what={one} onClick={() => add(value.length)} />
    </FieldGroup>
  );
}

/** Shows a color, and opens the browser's color picker. */
function Swatch(props: { label: string; color: string; onPick: (color: string) => void }) {
  const typed = props.color.trim();
  const color = typed && !colorProblem(typed) ? `#${typed.replace("#", "")}` : null;
  return (
    <span
      className={`relative h-10 w-10 shrink-0 overflow-hidden rounded-md border border-muted-foreground/60 focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background ${color ? "" : "border-dashed"}`}
      style={color ? { backgroundColor: color } : undefined}
    >
      <input
        type="color"
        aria-label={props.label}
        title={props.label}
        value={color?.toLowerCase() ?? "#000000"}
        onChange={(event) => props.onPick(event.target.value)}
        className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
      />
    </span>
  );
}

/** Facade phones: a number and the platform it's for, in each row. */
export function FacadePhonesField({ id, field, value, onChange }: ListProps<FacadePhone>) {
  const focusNext = useFocusNext();
  const set = (index: number, part: Partial<FacadePhone>) =>
    onChange(replaced(value, index, { ...value[index], ...part }));

  return (
    <FieldGroup label={field.label} help={field.help}>
      {value.map((row, index) => (
        <div
          key={row.id}
          role="group"
          aria-label={`Facade phone ${index + 1}`}
          className="my-1 flex min-w-0 items-end gap-2 border-l-2 pl-3 sm:border-l-0 sm:pl-0"
        >
          <div className="grid min-w-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-2">
            <TextField
              id={`${id}-${row.id}-platform`}
              label="Platform"
              value={row.platform}
              onChange={(platform) => set(index, { platform })}
            />
            <TextField
              id={`${id}-${row.id}-phone`}
              label="Phone"
              type="tel"
              value={row.phone}
              onChange={(phone) => set(index, { phone })}
            />
          </div>
          <RemoveButton
            label={`Remove Facade phone ${index + 1}`}
            onClick={() => {
              onChange(without(value, index));
              focusNext(`${id}-add`);
            }}
          />
        </div>
      ))}
      <AddButton
        id={`${id}-add`}
        what="Facade phone"
        onClick={() => {
          const row = newFacadePhone();
          onChange([...value, row]);
          focusNext(`${id}-${row.id}-platform`);
        }}
      />
    </FieldGroup>
  );
}
