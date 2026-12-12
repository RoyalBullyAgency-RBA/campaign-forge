import { createFileRoute, redirect, useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { z } from "zod";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signIn, whoAmI } from "@/functions/session";
import { nextPage } from "@/lib/next-page";
import { ActionForm } from "@/ui/action";
import { APP_NAME } from "@/lib/app-name";
import { OutsidePage } from "@/ui/outside";
import { HELP } from "@/ui/page";

// The way into the app. The team joins by invite, so there's no way to make an account here.
export const Route = createFileRoute("/sign-in")({
  validateSearch: z.object({
    next: z.string().optional(),
    recovery: z.enum(["reset", "expired"]).optional(),
  }),
  beforeLoad: async ({ search }) => {
    const who = await whoAmI();
    if (who.signedIn) redirect({ href: nextPage(search.next), throw: true });
  },
  head: () => ({ meta: [{ title: `Sign in · ${APP_NAME}` }] }),
  component: SignIn,
});

function SignIn() {
  const { next, recovery } = Route.useSearch();
  const [step, setStep] = useState<"sign-in" | "request" | "sent" | "reset" | "expired">(
    recovery ?? "sign-in",
  );
  const router = useRouter();
  const ready = useHydrated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [refused, setRefused] = useState<string | null>(null);

  const back = (
    <Button
      className="mt-2 w-full"
      variant="link"
      onClick={() => {
        setPassword("");
        setRefused(null);
        setStep("sign-in");
        return router.navigate({ to: "/sign-in", search: { next } });
      }}
    >
      Back to sign in
    </Button>
  );

  if (step === "request")
    return (
      <OutsidePage title="Reset your password">
        <p className={HELP}>Enter your team email to get a reset link.</p>
        <ActionForm onSubmit={() => setStep("sent")} className="mt-6 space-y-4">
          <div className="space-y-2">
            <Label htmlFor="recovery-email">Email</Label>
            <Input
              id="recovery-email"
              type="email"
              autoComplete="email"
              disabled={!ready}
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <Button type="submit" className="w-full">
            Send reset link
          </Button>
        </ActionForm>
        {back}
      </OutsidePage>
    );
  if (step === "sent")
    return (
      <OutsidePage title="Check your email">
        <p className={HELP}>
          If you have an account with this email, we’ve sent you a link to reset your password.
        </p>
        <Button variant="outline" className="mt-6 w-full" onClick={() => setStep("request")}>
          Try another email
        </Button>
        {back}
      </OutsidePage>
    );
  if (step === "expired")
    return (
      <OutsidePage title="This reset link no longer works">
        <p className={HELP}>It may have expired or already been used.</p>
        <Button className="mt-6 w-full" onClick={() => setStep("request")}>
          Request a new link
        </Button>
        {back}
      </OutsidePage>
    );
  if (step === "reset")
    return (
      <OutsidePage title="Set a new password">
        <p className={HELP}>Use at least 8 characters.</p>
        <ActionForm
          onSubmit={() => router.navigate({ to: "/dashboard" })}
          className="mt-6 space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              disabled={!ready}
              required
              minLength={8}
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </div>
          <Button type="submit" className="w-full">
            Save and sign in
          </Button>
        </ActionForm>
        {back}
      </OutsidePage>
    );

  const submit = async () => {
    setRefused(null);
    const result = await signIn({ data: { email, password } });
    if (!result.ok) {
      setRefused(result.error);
      return;
    }
    await router.navigate({ href: nextPage(next) });
  };

  return (
    <OutsidePage title="Sign in">
      <p className={HELP}>With the email and password of your account on the team.</p>
      <ActionForm onSubmit={submit} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="sign-in-email">Email</Label>
          <Input
            id="sign-in-email"
            type="email"
            autoComplete="email"
            required
            disabled={!ready}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </div>
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="sign-in-password">Password</Label>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-[0.8125rem]"
              onClick={() => {
                setPassword("");
                setStep("request");
              }}
            >
              Forgot password?
            </Button>
          </div>
          <Input
            id="sign-in-password"
            type="password"
            autoComplete="current-password"
            required
            disabled={!ready}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </div>
        {refused && (
          <p role="alert" className="text-sm text-red-400">
            {refused}
          </p>
        )}
        <Button type="submit" className="w-full">
          Sign in
        </Button>
      </ActionForm>
    </OutsidePage>
  );
}
