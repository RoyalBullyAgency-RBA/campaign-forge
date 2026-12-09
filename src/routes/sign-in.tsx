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
import { HELP } from "@/ui/page";

// The way into the app. The team joins by invite, so there's no way to make an account here.
export const Route = createFileRoute("/sign-in")({
  validateSearch: z.object({ next: z.string().optional() }),
  beforeLoad: async ({ search }) => {
    const who = await whoAmI();
    if (who.signedIn) redirect({ href: nextPage(search.next), throw: true });
  },
  head: () => ({ meta: [{ title: `Sign in · ${APP_NAME}` }] }),
  component: SignIn,
});

function SignIn() {
  const { next } = Route.useSearch();
  const router = useRouter();
  const ready = useHydrated();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [refused, setRefused] = useState<string | null>(null);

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
    <main className="flex min-h-screen items-center justify-center px-4 pb-20">
      <div className="w-full max-w-sm">
        <p className="text-center text-sm font-semibold tracking-tight">{APP_NAME}</p>
        <div className="mt-8 rounded-lg border bg-card p-6">
          <h1 className="text-xl font-semibold leading-7 tracking-tight">Sign in</h1>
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
              <Label htmlFor="sign-in-password">Password</Label>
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
        </div>
      </div>
    </main>
  );
}
