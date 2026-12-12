// Asking for a password reset link, from Sign in or from a reset link that no longer works. What
// it says after is the same whether the address has an account or not.
import { useHydrated } from "@tanstack/react-router";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { requestReset } from "@/functions/recovery";
import { ActionForm } from "@/ui/action";
import { OutsidePage } from "@/ui/outside";
import { HELP } from "@/ui/page";

export function ResetRequest({
  email: typed,
  onBack,
}: {
  /** What the person already typed as their email, if anything. */
  email: string;
  /** Back to Sign in. */
  onBack: () => unknown;
}) {
  const ready = useHydrated();
  const [email, setEmail] = useState(typed);
  const [sent, setSent] = useState(false);

  const back = (
    <Button className="mt-2 w-full" variant="link" onClick={onBack}>
      Back to sign in
    </Button>
  );

  if (sent)
    return (
      <OutsidePage title="Check your email">
        <p className={HELP}>
          If you have an account with this email, we’ve sent you a link to reset your password.
        </p>
        <Button variant="outline" className="mt-6 w-full" onClick={() => setSent(false)}>
          Try another email
        </Button>
        {back}
      </OutsidePage>
    );

  return (
    <OutsidePage title="Reset your password">
      <p className={HELP}>Enter your team email to get a reset link.</p>
      <ActionForm
        onSubmit={async () => {
          await requestReset({ data: { email } });
          setSent(true);
        }}
        className="mt-6 space-y-4"
      >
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
}
