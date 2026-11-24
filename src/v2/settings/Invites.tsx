import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ConfirmDialog } from "@/v2/components/ConfirmDialog";
import { ErrorMessage, Loading } from "@/v2/components/States";
import {
  rolesToGive,
  useCancelInvite,
  useCreateInvite,
  useInvites,
  type Invite,
  type Role,
} from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { Field } from "./Field";
import { emailMissing, nameMissing, showErrors } from "./forms";
import { Result } from "./Result";
import { RoleField } from "./RoleField";

export function Invites({ role }: { role: Role }) {
  const invites = useInvites();
  const cancel = useCancelInvite();
  const [inviting, setInviting] = useState(false);
  const [cancelling, setCancelling] = useState<Invite | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState("");
  const opener = useRef<HTMLButtonElement>(null);
  const wasInviting = useRef(false);
  // Closing the form puts the keyboard back where it was.
  useEffect(() => {
    if (wasInviting.current && !inviting) opener.current?.focus();
    wasInviting.current = inviting;
  }, [inviting]);

  const close = (done = "") => {
    setInviting(false);
    setResult(done);
  };

  return (
    <div className="grid gap-5">
      {inviting ? (
        <InviteForm role={role} onClose={close} />
      ) : (
        <Button
          ref={opener}
          variant="outline"
          className="justify-self-start"
          onClick={() => {
            setResult("");
            setInviting(true);
          }}
        >
          Invite someone
        </Button>
      )}
      {!invites.data && invites.isPending && <Loading />}
      {!invites.data && invites.isError && (
        <ErrorMessage error={invites.error} onRetry={() => void invites.refetch()} />
      )}
      {invites.data?.length === 0 && (
        <p className="text-sm text-muted-foreground">No invites waiting.</p>
      )}
      {!!invites.data?.length && (
        <ul aria-label="Invites" className="divide-y">
          {invites.data.map((invite) => (
            <InviteRow
              key={invite.id}
              invite={invite}
              onResult={setResult}
              onCancel={() => {
                setResult("");
                setCancelling(invite);
                setConfirming(true);
              }}
            />
          ))}
        </ul>
      )}
      <Result>{result}</Result>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Cancel the invite for ${cancelling?.name}?`}
        description="Its link would stop working."
        confirmLabel="Cancel invite"
        cancelLabel="Keep invite"
        destructive
        onConfirm={async () => {
          if (!cancelling) return;
          await cancel.mutateAsync(cancelling.id);
          setResult(`The invite for ${cancelling.name} is off this list. Nothing was saved.`);
        }}
      />
    </div>
  );
}

type RowProps = { invite: Invite; onResult: (result: string) => void; onCancel: () => void };

function InviteRow({ invite, onResult, onCancel }: RowProps) {
  const { name, email, role, link } = invite;
  const input = useRef<HTMLInputElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      onResult("Link copied. It's a sample link and opens nothing.");
    } catch {
      input.current?.select();
      onResult("The link couldn't be copied. It's selected, so copy it yourself.");
    }
  };

  return (
    <li className="grid min-w-0 gap-3 py-4 first:pt-0 last:pb-0">
      <div className="min-w-0">
        <h3 className="break-words text-sm font-medium">{name}</h3>
        <p className="break-words text-sm text-muted-foreground">{email}</p>
        <p className="mt-1 text-sm">Role: {role}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Input
          ref={input}
          readOnly
          value={link}
          aria-label={`Invite link for ${name}`}
          onFocus={(event) => event.target.select()}
          className="w-auto min-w-0 flex-1 basis-60"
        />
        <Button variant="outline" aria-label={`Copy link for ${name}`} onClick={() => void copy()}>
          Copy link
        </Button>
        <Button variant="outline" aria-label={`Cancel invite for ${name}`} onClick={onCancel}>
          Cancel invite
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">This is a sample link and opens nothing.</p>
    </li>
  );
}

function InviteForm({ role, onClose }: { role: Role; onClose: (done?: string) => void }) {
  const create = useCreateInvite();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [given, setGiven] = useState<Role>("Member");
  const [errors, setErrors] = useState<{ name?: string | null; email?: string | null }>({});
  useLeaveGuard(name !== "" || email !== "");

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const wrong = { name: nameMissing(name), email: emailMissing(email) };
    showErrors(event.currentTarget, () => setErrors(wrong));
    if (wrong.name || wrong.email) return;
    try {
      await create.mutateAsync({ name, email, role: given });
      onClose(`The invite for ${name.trim()} is on this page. Nothing was saved or sent.`);
    } catch {
      // create.error is shown below, and the typing stays.
    }
  };

  return (
    <form
      noValidate
      aria-label="Invite someone"
      onSubmit={(event) => void save(event)}
      className="grid max-w-md gap-5"
    >
      <Field
        label="Name"
        value={name}
        onValue={(value) => {
          setName(value);
          setErrors({ ...errors, name: null });
        }}
        error={errors.name}
        autoFocus
      />
      <Field
        label="Email"
        type="email"
        value={email}
        onValue={(value) => {
          setEmail(value);
          setErrors({ ...errors, email: null });
        }}
        error={errors.email}
      />
      <RoleField
        role={given}
        onRole={setGiven}
        whyNot={(each) =>
          rolesToGive(role).includes(each) ? null : `Only an Owner can invite an ${each}.`
        }
      />
      {create.isError && <ErrorMessage error={create.error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={create.isPending}>
          Create invite link
        </Button>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
