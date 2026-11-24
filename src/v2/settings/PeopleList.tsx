import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/v2/components/ConfirmDialog";
import { ErrorMessage } from "@/v2/components/States";
import {
  useChangePerson,
  useRemovePerson,
  whyNotEdit,
  whyNotRemove,
  whyNotRole,
  type Person,
  type Role,
} from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { Field } from "./Field";
import { nameMissing, showErrors } from "./forms";
import { Result } from "./Result";
import { RoleField } from "./RoleField";

const called = (person: Person) => person.name || person.email;

export function PeopleList({ people, role }: { people: Person[]; role: Role }) {
  const remove = useRemovePerson();
  const [removing, setRemoving] = useState<Person | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState("");

  return (
    <>
      <ul aria-label="People" className="divide-y">
        {people.map((person) => (
          <PersonRow
            key={person.id}
            person={person}
            people={people}
            role={role}
            onResult={setResult}
            onRemove={() => {
              setResult("");
              setRemoving(person);
              setConfirming(true);
            }}
          />
        ))}
      </ul>
      <div className="mt-3">
        <Result>{result}</Result>
      </div>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove ${removing ? called(removing) : ""}?`}
        description="Their access here would end straight away, and they would keep their account in the old app. This is a preview: nothing is saved."
        confirmLabel="Remove person"
        destructive
        onConfirm={async () => {
          if (!removing) return;
          await remove.mutateAsync(removing.id);
          setResult(`${called(removing)} is off this list. Nothing was saved.`);
        }}
      />
    </>
  );
}

type RowProps = {
  person: Person;
  people: Person[];
  role: Role;
  onResult: (result: string) => void;
  onRemove: () => void;
};

function PersonRow({ person, people, role, onResult, onRemove }: RowProps) {
  const [editing, setEditing] = useState(false);
  const id = useId();
  const noEdit = whyNotEdit(role, person);
  const noRemove = whyNotRemove(role, person, people);
  const close = (done = "") => {
    setEditing(false);
    onResult(done);
  };
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // Closing the form puts the keyboard back where it was, unless it went to another form.
  useEffect(() => {
    if (wasEditing.current && !editing && document.activeElement === document.body) {
      opener.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  return (
    <li className="min-w-0 py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1 basis-56">
          <h3 className="break-words text-sm font-medium">
            {called(person)}
            {person.isYou && <span className="font-normal text-muted-foreground"> (You)</span>}
          </h3>
          <p className="break-words text-sm text-muted-foreground">{person.email}</p>
          <p className="mt-1 text-sm">Role: {person.role}</p>
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              ref={opener}
              variant="outline"
              disabled={!!noEdit}
              aria-label={`Edit ${called(person)}`}
              aria-describedby={noEdit ? `${id}-edit` : undefined}
              onClick={() => {
                onResult("");
                setEditing(true);
              }}
            >
              Edit
            </Button>
            <Button
              variant="outline"
              disabled={!!noRemove}
              aria-label={`Remove ${called(person)}`}
              aria-describedby={noRemove ? `${id}-remove` : undefined}
              onClick={onRemove}
            >
              Remove
            </Button>
          </div>
        )}
      </div>
      {!editing && (noEdit || noRemove) && (
        <div className="mt-2 text-sm text-muted-foreground">
          {noEdit && <p id={`${id}-edit`}>{noEdit}</p>}
          {noRemove && <p id={`${id}-remove`}>{noRemove}</p>}
        </div>
      )}
      {editing && <PersonForm person={person} people={people} role={role} onClose={close} />}
    </li>
  );
}

type FormProps = Pick<RowProps, "person" | "people" | "role"> & {
  onClose: (done?: string) => void;
};

function PersonForm({ person, people, role, onClose }: FormProps) {
  const change = useChangePerson();
  const [name, setName] = useState(person.name);
  const [next, setNext] = useState(person.role);
  const [error, setError] = useState<string | null>(null);
  useLeaveGuard(name !== person.name || next !== person.role);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wrong = nameMissing(name);
    if (wrong) return showErrors(event.currentTarget, () => setError(wrong));
    try {
      await change.mutateAsync({ id: person.id, name, role: next });
      onClose(`${name.trim()} is changed on this page. Nothing was saved.`);
    } catch {
      // change.error is shown below, and the typing stays.
    }
  };

  return (
    <form
      noValidate
      aria-label={`Edit ${called(person)}`}
      onSubmit={(event) => void save(event)}
      className="mt-4 grid max-w-md gap-5"
    >
      <Field
        label="Name"
        value={name}
        onValue={(value) => {
          setName(value);
          setError(null);
        }}
        error={error}
        autoFocus
      />
      <RoleField
        role={next}
        onRole={setNext}
        whyNot={(each) => whyNotRole(role, person, each, people)}
      />
      {change.isError && <ErrorMessage error={change.error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={change.isPending}>
          Save person
        </Button>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
