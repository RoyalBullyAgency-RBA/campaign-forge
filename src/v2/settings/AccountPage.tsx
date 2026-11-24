import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Section } from "@/v2/components/Page";
import { ErrorMessage, PreviewOnly } from "@/v2/components/States";
import { passwordProblem, useChangeAccount, useCurrentPerson, type Person } from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { Field } from "./Field";
import { emailMissing, nameMissing, showErrors } from "./forms";
import { Result } from "./Result";
import { SecretField } from "./SecretField";

export default function AccountPage() {
  const person = useCurrentPerson().data;
  return (
    <div className="grid gap-8">
      <h2 className="sr-only">Account</h2>
      <PreviewOnly>Your real name, email and password stay as they are.</PreviewOnly>
      <div>
        {person && <NameAndEmail person={person} />}
        <Password />
      </div>
    </div>
  );
}

function NameAndEmail({ person }: { person: Person }) {
  const change = useChangeAccount();
  // Only what was typed, so a profile that arrives late still shows.
  const [typed, setTyped] = useState<{ name?: string; email?: string }>({});
  const [errors, setErrors] = useState<{ name?: string | null; email?: string | null }>({});
  const [done, setDone] = useState(false);
  const name = typed.name ?? person.name;
  const email = typed.email ?? person.email;
  useLeaveGuard(name !== person.name || email !== person.email);

  const type = (what: "name" | "email") => (value: string) => {
    setTyped({ ...typed, [what]: value });
    setErrors({ ...errors, [what]: null });
    setDone(false);
  };

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wrong = { name: nameMissing(name), email: emailMissing(email) };
    showErrors(event.currentTarget, () => setErrors(wrong));
    if (wrong.name || wrong.email) return setDone(false);
    try {
      await change.mutateAsync({ name, email });
      setTyped({});
      setDone(true);
    } catch {
      // change.error is shown below, and the typing stays.
    }
  };

  return (
    <Section title="Name and email">
      <form noValidate onSubmit={(event) => void save(event)} className="grid max-w-md gap-5">
        <Field label="Name" value={name} onValue={type("name")} error={errors.name} />
        <Field
          label="Email"
          type="email"
          value={email}
          onValue={type("email")}
          error={errors.email}
        />
        {change.isError && <ErrorMessage error={change.error} />}
        <div className="grid gap-2">
          <Button type="submit" disabled={change.isPending} className="justify-self-start">
            Save name and email
          </Button>
          <Result>
            {done && "Nothing was saved. The new name and email show here until the page reloads."}
          </Result>
        </div>
      </form>
    </Section>
  );
}

type PasswordInput = "current" | "next" | "repeat";

function Password() {
  const current = useRef<HTMLInputElement>(null);
  const next = useRef<HTMLInputElement>(null);
  const repeat = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState({ current: false, next: false, repeat: false });
  const [error, setError] = useState<{ at: PasswordInput; message: string } | null>(null);
  const [done, setDone] = useState(false);
  useLeaveGuard(filled.current || filled.next || filled.repeat);

  const [onFilled] = useState(() => {
    const mark = (input: PasswordInput) => (is: boolean) => {
      setFilled((before) => ({ ...before, [input]: is }));
      setError(null);
      if (is) setDone(false);
    };
    return { current: mark("current"), next: mark("next"), repeat: mark("repeat") };
  });

  const change = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!current.current || !next.current || !repeat.current) return;
    const hasCurrent = current.current.value !== "";
    const newLength = next.current.value.length;
    const repeatMatches = next.current.value === repeat.current.value;
    const message = passwordProblem({ hasCurrent, newLength, repeatMatches });
    if (message) {
      const longEnough = !passwordProblem({ hasCurrent, newLength, repeatMatches: true });
      const at = !hasCurrent ? "current" : longEnough ? "repeat" : "next";
      showErrors(event.currentTarget, () => setError({ at, message }));
      setDone(false);
      return;
    }
    for (const input of [current, next, repeat]) input.current!.value = "";
    setFilled({ current: false, next: false, repeat: false });
    setError(null);
    setDone(true);
  };

  const errorAt = (input: PasswordInput) => (error?.at === input ? error.message : null);

  return (
    <Section
      title="Password"
      description="Type something made up here, not your real password."
    >
      <form noValidate onSubmit={change} className="grid max-w-md gap-5">
        <SecretField
          label="Current password"
          input={current}
          onFilled={onFilled.current}
          error={errorAt("current")}
        />
        <SecretField
          label="New password"
          input={next}
          onFilled={onFilled.next}
          error={errorAt("next")}
        />
        <SecretField
          label="Repeat new password"
          input={repeat}
          onFilled={onFilled.repeat}
          error={errorAt("repeat")}
        />
        <div className="grid gap-2">
          <Button type="submit" variant="outline" className="justify-self-start">
            Change password
          </Button>
          <Result>{done && "Nothing was saved. Your password is the same as before."}</Result>
        </div>
      </form>
    </Section>
  );
}
