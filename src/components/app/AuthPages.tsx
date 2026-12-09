// Signing in, joining with an invite link, and the page for an account that isn't on the team.
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate } from "@tanstack/react-router";
import { ShieldOff } from "lucide-react";
import { useState, type FormEvent, type ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { keys, team, useMe, useWrite } from "@/data/queries";
import { ROLE_LABEL } from "@/domain/team";

import { Wordmark } from "./Shell";
import { Loading, QueryError } from "./status";
import { Hint } from "./ui";

function Centered({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Wordmark />
        </div>
        {children}
      </div>
    </div>
  );
}

function Field({
  id,
  label,
  ...input
}: { id: string; label: string } & React.ComponentProps<typeof Input>) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input id={id} className="h-9" {...input} />
    </div>
  );
}

function SignInForm({ onDone, submitLabel }: { onDone: () => void; submitLabel: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signIn = useWrite(team.signIn, () => [keys.me]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    signIn.mutate([email, password], { onSuccess: onDone });
  };
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field
        id="email"
        label="Email"
        type="email"
        autoComplete="email"
        required
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        id="password"
        label="Password"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button type="submit" className="w-full" disabled={signIn.isPending}>
        {submitLabel}
      </Button>
    </form>
  );
}

export function SignInPage() {
  const navigate = useNavigate();
  const me = useMe();
  if (me.data) {
    void navigate({ to: "/dashboard", replace: true });
    return <Loading />;
  }
  return (
    <Centered>
      <h1 className="text-xl font-semibold tracking-tight">Sign in</h1>
      <Hint className="mb-6 mt-1">For the agency's team. New here? Open your invite link.</Hint>
      <SignInForm submitLabel="Sign in" onDone={() => void navigate({ to: "/dashboard" })} />
    </Centered>
  );
}

export function JoinPage({ token }: { token: string }) {
  const navigate = useNavigate();
  const me = useMe();
  const invite = useQuery({ queryKey: ["invite", token], queryFn: () => team.inviteRole(token) });
  const accept = useWrite(team.acceptInvite, () => [keys.me, keys.team]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const signUp = useWrite(team.signUp, () => [keys.me]);

  if (me.isPending || invite.isPending) return <Loading />;
  if (invite.isError) return <QueryError error={invite.error} />;
  if (me.isError) return <QueryError error={me.error} />;

  if (invite.data === null)
    return (
      <Centered>
        <h1 className="text-xl font-semibold tracking-tight">This invite link doesn't work</h1>
        <Hint className="mt-1">
          It was revoked, or it was copied wrong. Ask an owner or admin for a new one.
        </Hint>
      </Centered>
    );

  const role = ROLE_LABEL[invite.data];
  const join = (memberName: string) =>
    accept.mutate([token, memberName], { onSuccess: () => void navigate({ to: "/dashboard" }) });

  if (me.data?.kind === "member")
    return (
      <Centered>
        <h1 className="text-xl font-semibold tracking-tight">You're already on the team</h1>
        <Hint className="mb-6 mt-1">Signed in as {me.data.email}.</Hint>
        <Button asChild className="w-full">
          <Link to="/dashboard">Open Campaign Forge</Link>
        </Button>
      </Centered>
    );

  if (me.data?.kind === "not_staff")
    return (
      <Centered>
        <h1 className="text-xl font-semibold tracking-tight">Join as {role}</h1>
        <Hint className="mb-6 mt-1">Signed in as {me.data.email}.</Hint>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            join(name);
          }}
        >
          <Field
            id="join-name"
            label="Your name"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" className="w-full" disabled={!name.trim() || accept.isPending}>
            Join the team
          </Button>
        </form>
      </Centered>
    );

  return (
    <Centered>
      <h1 className="text-xl font-semibold tracking-tight">Join as {role}</h1>
      <Hint className="mb-6 mt-1">You've been invited to the agency's Campaign Forge.</Hint>
      <Tabs defaultValue="new">
        <TabsList className="mb-4 grid w-full grid-cols-2">
          <TabsTrigger value="new">Create account</TabsTrigger>
          <TabsTrigger value="existing">I have an account</TabsTrigger>
        </TabsList>
        <TabsContent value="new">
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              signUp.mutate([email, password, name], { onSuccess: () => join(name) });
            }}
          >
            <Field
              id="new-name"
              label="Your name"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <Field
              id="new-email"
              label="Email"
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Field
              id="new-password"
              label="Password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
            <Button
              type="submit"
              className="w-full"
              disabled={signUp.isPending || accept.isPending}
            >
              Create account and join
            </Button>
          </form>
        </TabsContent>
        <TabsContent value="existing">
          <SignInForm submitLabel="Sign in" onDone={() => undefined} />
          <Hint className="mt-3">After signing in, you'll confirm your name to join.</Hint>
        </TabsContent>
      </Tabs>
    </Centered>
  );
}

export function NotStaff({ email }: { email: string }) {
  const out = useWrite(team.signOut, () => [keys.me]);
  return (
    <div className="flex h-screen items-center justify-center bg-background p-6 text-center">
      <div className="max-w-sm">
        <ShieldOff className="mx-auto h-8 w-8 text-muted-foreground" aria-hidden />
        <h1 className="mt-4 text-xl font-semibold">This account isn't on the team</h1>
        <p className="mt-2 text-[0.8125rem] leading-5 text-muted-foreground">
          {email} is signed in, but Campaign Forge is for agency staff. Ask an owner or admin for an
          invite link, then open it while signed in.
        </p>
        <button
          type="button"
          onClick={() => out.mutate([])}
          className="mt-5 text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Sign out
        </button>
      </div>
    </div>
  );
}
