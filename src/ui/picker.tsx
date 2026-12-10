// One choice from a short list: a button showing the choice, which opens the list under it. The
// kit's Select hides the rest of the page from screen readers while its list is open, and leaves
// that page's controls focusable, so a page with one open isn't usable by everyone (WCAG 4.1.2).
// This list opens beside the page instead, as a popover: arrow keys move through it, Enter or Space
// picks, and Escape or a click elsewhere closes it.
import * as Popover from "@radix-ui/react-popover";
import { Check, ChevronDown } from "lucide-react";
import { useId, useRef, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type Choice<T extends string> = { value: T; label: string };

export function Picker<T extends string>({
  id,
  name,
  value,
  choices,
  onPick,
  disabled,
  className,
}: {
  /** The button's id, for a label beside it. */
  id?: string;
  /** What's being picked, as a screen reader says it: "New invite link", "Role for Priya". */
  name: string;
  value: T;
  choices: readonly Choice<T>[];
  /** Called with a choice other than the one shown. */
  onPick: (value: T) => void;
  disabled?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const list = useId();
  const options = useRef<(HTMLDivElement | null)[]>([]);
  const shown = choices.find((choice) => choice.value === value);

  const focus = (at: number) => {
    const count = choices.length;
    options.current[((at % count) + count) % count]?.focus();
  };

  const pick = (picked: T) => {
    setOpen(false);
    if (picked !== value) onPick(picked);
  };

  const onKey = (event: KeyboardEvent<HTMLDivElement>, at: number, choice: Choice<T>) => {
    const moves: Record<string, number> = {
      ArrowDown: at + 1,
      ArrowUp: at - 1,
      Home: 0,
      End: choices.length - 1,
    };
    const to = moves[event.key];
    if (to !== undefined) {
      event.preventDefault();
      focus(to);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      pick(choice.value);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger asChild>
        <Button
          id={id}
          type="button"
          variant="outline"
          role="combobox"
          aria-label={name}
          aria-expanded={open}
          aria-haspopup="listbox"
          aria-controls={list}
          disabled={disabled}
          className={cn("h-9 w-32 justify-between px-3 font-normal", className)}
        >
          <span className="truncate">{shown?.label}</span>
          <ChevronDown className="h-4 w-4 opacity-50" aria-hidden />
        </Button>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={4}
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            focus(shown ? choices.indexOf(shown) : 0);
          }}
          className="z-50 min-w-[8rem] rounded-md border bg-popover p-1 text-popover-foreground shadow-md data-[state=open]:animate-in data-[state=open]:fade-in-0 data-[state=open]:zoom-in-95"
        >
          <div id={list} role="listbox" aria-label={name}>
            {choices.map((choice, at) => (
              <div
                key={choice.value}
                ref={(option) => {
                  options.current[at] = option;
                }}
                role="option"
                aria-selected={choice.value === value}
                tabIndex={-1}
                onClick={() => pick(choice.value)}
                onKeyDown={(event) => onKey(event, at, choice)}
                className="relative flex cursor-pointer select-none items-center rounded-sm py-1.5 pl-2 pr-8 text-sm outline-none hover:bg-accent hover:text-accent-foreground focus:bg-accent focus:text-accent-foreground"
              >
                {choice.label}
                {choice.value === value && (
                  <Check className="absolute right-2 h-4 w-4" aria-hidden />
                )}
              </div>
            ))}
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
