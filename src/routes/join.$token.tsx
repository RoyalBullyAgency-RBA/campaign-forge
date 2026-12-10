import { createFileRoute, Link, redirect, useHydrated, useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NAME_LENGTH, PASSWORD_LENGTH } from "@/functions/account";
import { signOut, type Role } from "@/functions/session";
import { invitation, joinAsMe, joinWithNewAccount } from "@/functions/team";
import { APP_NAME } from "@/lib/app-name";
import { FIRST_PAGE } from "@/lib/next-page";
import { aRole } from "@/lib/people";
import type { Result } from "@/lib/result";
import { ActionForm } from "@/ui/action";
import { OutsidePage } from "@/ui/outside";
import { HELP } from "@/ui/page";

// An invite link: whoever opens it joins the team with its role, with an account they make here or
// the one they're signed in to. A revoked or mistyped link says so and lets nobody in.
export const Route = createFileRoute("/join/$token")({
  loader: async ({ params }) => {
    const found = await invitation({ data: { token: params.token } });
    // Someone already on the team has nothing to join.
    if (found.valid && found.onTeam) redirect({ href: FIRST_PAGE, throw: true });
    return found;
  },
  head: () => ({ meta: [{ title: `Join the team · ${APP_NAME}` }] }),
  component: Join,
});

function Join() {
  const found = Route.useLoaderData();
  if (!found.valid) return <LinkGone />;
  if (found.signedInAs === null) return <NewAccount role={found.role} />;
  return <SignedIn role={found.role} email={found.signedInAs} />;
}

function LinkGone() {
  return (
    <OutsidePage title="This invite link doesn't work">
      <p className={HELP}>
        It was revoked, or it&apos;s mistyped. Ask an owner or admin of the team for a new link.
      </p>
      <p className="mt-6 text-sm">
        <Link to="/sign-in" className="underline underline-offset-4">
          Sign in
        </Link>{" "}
        if you&apos;re already on the team.
      </p>
    </OutsidePage>
  );
}

function Field({
  id,
  label,
  help,
  children,
}: {
  id: string;
  label: string;
  help?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {help && (
        <p id={`${id}-help`} className={HELP}>
          {help}
        </p>
      )}
    </div>
  );
}

/** Joins with what the form sends, then opens the app; or says why it couldn't. */
function useJoin(send: () => Promise<Result<null>>) {
  const router = useRouter();
  const [refused, setRefused] = useState<string | null>(null);
  const join = async () => {
    setRefused(null);
    const joined = await send();
    if (!joined.ok) {
      setRefused(joined.error);
      return;
    }
    await router.navigate({ href: FIRST_PAGE });
  };
  return { join, refused };
}

function Refused({ refused }: { refused: string | null }) {
  if (!refused) return null;
  return (
    <p role="alert" className="text-sm text-red-400">
      {refused}
    </p>
  );
}

function NewAccount({ role }: { role: Role }) {
  const { token } = Route.useParams();
  const ready = useHydrated();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const { join, refused } = useJoin(() =>
    joinWithNewAccount({ data: { token, name, email, password } }),
  );

  return (
    <OutsidePage title="Join the team">
      <p className={HELP}>You&apos;re invited as {aRole(role)}.</p>
      <p className={HELP}>Make your account to join.</p>
      <ActionForm onSubmit={join} className="mt-6 space-y-4">
        <Field id="join-name" label="Name">
          <Input
            id="join-name"
            autoComplete="name"
            required
            maxLength={NAME_LENGTH}
            disabled={!ready}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Field id="join-email" label="Email">
          <Input
            id="join-email"
            type="email"
            autoComplete="email"
            required
            disabled={!ready}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field id="join-password" label="Password" help={`At least ${PASSWORD_LENGTH} characters.`}>
          <Input
            id="join-password"
            type="password"
            autoComplete="new-password"
            aria-describedby="join-password-help"
            required
            minLength={PASSWORD_LENGTH}
            disabled={!ready}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Refused refused={refused} />
        <Button
          type="submit"
          className="w-full"
          disabled={name.trim() === "" || email.trim() === "" || password.length < PASSWORD_LENGTH}
        >
          Make account and join
        </Button>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{" "}
        <Link
          to="/sign-in"
          search={{ next: `/join/${token}` }}
          className="text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </OutsidePage>
  );
}

function SignedIn({ role, email }: { role: Role; email: string }) {
  const { token } = Route.useParams();
  const router = useRouter();
  const ready = useHydrated();
  const [name, setName] = useState("");
  const { join, refused } = useJoin(() => joinAsMe({ data: { token, name } }));

  const otherAccount = async () => {
    await signOut();
    await router.invalidate();
  };

  return (
    <OutsidePage title="Join the team">
      <p className={HELP}>Signed in as {email}.</p>
      <p className={HELP}>You&apos;re invited as {aRole(role)}.</p>
      <ActionForm onSubmit={join} className="mt-6 space-y-4">
        <Field id="join-name" label="Name" help="How you appear to the team.">
          <Input
            id="join-name"
            autoComplete="name"
            aria-describedby="join-name-help"
            required
            maxLength={NAME_LENGTH}
            disabled={!ready}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </Field>
        <Refused refused={refused} />
        <Button type="submit" className="w-full" disabled={name.trim() === ""}>
          Join the team
        </Button>
      </ActionForm>
      <Button
        variant="link"
        className="mt-3 w-full text-muted-foreground underline underline-offset-4"
        onClick={otherAccount}
      >
        Use another account
      </Button>
    </OutsidePage>
  );
}
