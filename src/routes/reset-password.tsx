import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PASSWORD_LENGTH } from "@/functions/account";
import { closeReset, LINK_GONE, openReset, resetOpen, saveNewPassword } from "@/functions/recovery";
import { APP_NAME } from "@/lib/app-name";
import { FIRST_PAGE } from "@/lib/next-page";
import { showError } from "@/lib/show-error";
import { ActionForm } from "@/ui/action";
import { OutsidePage } from "@/ui/outside";
import { HELP } from "@/ui/page";
import { ResetRequest } from "@/ui/reset-request";

// Where a password reset link from the email lands. The auth server puts the link's session in the
// address after `#`, which only the page sees: it's taken off the address at once and handed to
// the server, which holds it for the new password. A link that's mistyped, ran out or was used
// already lands here with an error instead, and offers to send a new one. The link held before
// is used only when the address carries nothing, as on a reload.
export const Route = createFileRoute("/reset-password")({
  loader: async () => ({ held: await resetOpen() }),
  head: () => ({ meta: [{ title: `Reset your password · ${APP_NAME}` }] }),
  component: ResetPassword,
});

/** The session the auth server put after `#` in the address, if it put one there. */
function linkSession(hash: string): { accessToken: string; refreshToken: string } | null {
  const given = new URLSearchParams(hash.replace(/^#/, ""));
  const accessToken = given.get("access_token");
  const refreshToken = given.get("refresh_token");
  return accessToken && refreshToken ? { accessToken, refreshToken } : null;
}

type Step = "opening" | "reset" | "gone" | "request";

function ResetPassword() {
  const { held } = Route.useLoaderData();
  const router = useRouter();
  const [step, setStep] = useState<Step>("opening");

  useEffect(() => {
    const hash = window.location.hash;
    const session = linkSession(hash);
    // Off the address before anything else, so it's in no history, bookmark or shared link.
    window.history.replaceState(window.history.state, "", window.location.pathname);
    if (!hash.replace(/^#/, "")) {
      setStep(held ? "reset" : "gone");
      return;
    }
    if (!session) {
      closeReset().then(
        () => setStep("gone"),
        (error: unknown) => {
          setStep("gone");
          showError(error);
        },
      );
      return;
    }
    openReset({ data: session }).then(
      (opened) => setStep(opened.ok ? "reset" : "gone"),
      (error: unknown) => {
        setStep("gone");
        showError(error);
      },
    );
  }, [held]);

  const toSignIn = () => router.navigate({ to: "/sign-in" });

  if (step === "request") return <ResetRequest email="" onBack={toSignIn} />;
  if (step === "gone")
    return (
      <OutsidePage title="This reset link no longer works">
        <p className={HELP}>It may have expired or already been used.</p>
        <Button className="mt-6 w-full" onClick={() => setStep("request")}>
          Request a new link
        </Button>
        <Button className="mt-2 w-full" variant="link" onClick={toSignIn}>
          Back to sign in
        </Button>
      </OutsidePage>
    );
  if (step === "reset") return <NewPassword onGone={() => setStep("gone")} />;
  return (
    <OutsidePage title="Opening your reset link">
      <p className={HELP}>One moment.</p>
    </OutsidePage>
  );
}

function NewPassword({ onGone }: { onGone: () => void }) {
  const router = useRouter();
  const ready = useHydrated();
  const [password, setPassword] = useState("");
  const [refused, setRefused] = useState<string | null>(null);

  const save = async () => {
    setRefused(null);
    const saved = await saveNewPassword({ data: { password } });
    if (saved.ok) {
      await router.navigate({ href: FIRST_PAGE });
      return;
    }
    if (saved.error === LINK_GONE) {
      onGone();
      return;
    }
    setRefused(saved.error);
  };

  return (
    <OutsidePage title="Set a new password">
      <p id="new-password-help" className={HELP}>
        Use at least {PASSWORD_LENGTH} characters.
      </p>
      <ActionForm onSubmit={save} className="mt-6 space-y-4">
        <div className="space-y-2">
          <Label htmlFor="new-password">New password</Label>
          <Input
            id="new-password"
            type="password"
            autoComplete="new-password"
            aria-describedby="new-password-help"
            disabled={!ready}
            required
            minLength={PASSWORD_LENGTH}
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
          Save and sign in
        </Button>
      </ActionForm>
      <Button
        className="mt-2 w-full"
        variant="link"
        onClick={() => router.navigate({ to: "/sign-in" })}
      >
        Back to sign in
      </Button>
    </OutsidePage>
  );
}
