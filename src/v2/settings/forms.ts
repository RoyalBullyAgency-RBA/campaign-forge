import { flushSync } from "react-dom";
import { emailProblem } from "@/v2/data";

export const nameMissing = (name: string) => (name.trim() ? null : "Add a name.");

export const emailMissing = (email: string) =>
  email.trim() ? emailProblem(email) : "Add an email address.";

/** Shows a form's errors and moves to the first field that has one. */
export function showErrors(form: HTMLFormElement, show: () => void) {
  flushSync(show);
  form.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
}
