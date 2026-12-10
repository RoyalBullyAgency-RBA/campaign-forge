// The one way a control does its work. A page the server rendered shows its controls before they
// work, and a click then is lost. A control here is off until the page is hydrated and while its
// own work runs, and shows the error when that work fails. Lint sends every button and form that
// does something through this file.
import {
  createContext,
  forwardRef,
  useContext,
  type ButtonHTMLAttributes,
  type FormHTMLAttributes,
  type MouseEvent,
} from "react";

import { useAction } from "./use-action";

/** Whether the form a button sits in is busy, so its submit button is off with it. */
const FormBusy = createContext(false);

const nothing = () => undefined;

export type ActionButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onClick"> & {
  /** The button's work. It may return a promise: the button is off until that settles. */
  onClick?: ((event: MouseEvent<HTMLButtonElement>) => unknown) | undefined;
};

/** A button with no look of its own. The kit's `Button` is this with its styles. */
export const ActionButton = forwardRef<HTMLButtonElement, ActionButtonProps>(
  ({ onClick, disabled, type, ...props }, ref) => {
    const { run, busy } = useAction(onClick ?? nothing);
    const formBusy = useContext(FormBusy);
    // A button with no type submits its form.
    const submits = type === undefined || type === "submit";
    return (
      <button
        ref={ref}
        type={type}
        disabled={disabled === true || busy || (submits && formBusy)}
        onClick={run}
        {...props}
      />
    );
  },
);
ActionButton.displayName = "ActionButton";

export type ActionFormProps = Omit<FormHTMLAttributes<HTMLFormElement>, "onSubmit" | "action"> & {
  /** The form's work, run when it's submitted. It may return a promise, as a button's may. */
  onSubmit: () => unknown;
};

/**
 * A form whose submit runs `onSubmit`, never the browser's own page load. Its submit buttons are
 * off until the page is hydrated and while the work runs, so Enter does nothing before then either.
 */
export function ActionForm({ onSubmit, children, ...props }: ActionFormProps) {
  const { run, busy } = useAction(onSubmit);
  return (
    <form
      {...props}
      onSubmit={(event) => {
        event.preventDefault();
        run();
      }}
    >
      <FormBusy.Provider value={busy}>{children}</FormBusy.Provider>
    </form>
  );
}
