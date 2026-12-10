import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  changeEmail,
  changePassword,
  NAME_LENGTH,
  PASSWORD_LENGTH,
  saveName,
} from "@/functions/account";
import { keptEmail } from "@/lib/email";
import { showError } from "@/lib/show-error";
import { ActionForm } from "@/ui/action";
import { APP_NAME } from "@/lib/app-name";
import { useMe } from "@/ui/me-context";
import { useSignOut } from "@/ui/use-sign-out";
import { Panel, SettingRow } from "@/ui/page";

// A teammate's own account: how they appear to the team, their email, their password, and signing
// out. The link sent to a new email lands here.
export const Route = createFileRoute("/_team/settings/account")({
  head: () => ({ meta: [{ title: `Account · ${APP_NAME}` }] }),
  component: Account,
});

function Account() {
  return (
    <>
      <NameAndEmail />
      <Password />
      <SignOut />
    </>
  );
}

/**
 * What the auth server put after the # of the address it sent back here from an email's link: a
 * session this page doesn't use, or why the link didn't work. It comes off the address, so the
 * session's tokens aren't left in it, and a failure is shown.
 */
function useLandingFromLink() {
  useEffect(() => {
    const { hash, pathname, search } = window.location;
    if (hash === "") return;
    window.history.replaceState(window.history.state, "", pathname + search);
    const said = new URLSearchParams(hash.slice(1));
    const failed = said.get("error_description");
    if (failed) showError(failed);
    const message = said.get("message");
    if (message) toast(message);
  }, []);
}

function NameAndEmail() {
  const me = useMe();
  const router = useRouter();
  const ready = useHydrated();
  useLandingFromLink();
  // Once a link has gone to a new email, that's the one shown, until it's opened.
  const asked = me.newEmail ?? me.email;
  const [name, setName] = useState(me.name);
  const [email, setEmail] = useState(asked);
  const typed = name.trim();
  // Compared as the auth server keeps an email, so one typed in capitals is the same address.
  const typedEmail = keptEmail(email);
  const nameChanged = typed !== me.name;
  const emailChanged =
    typedEmail !== "" && typedEmail !== keptEmail(asked) && typedEmail !== keptEmail(me.email);

  const save = async () => {
    if (nameChanged) {
      const saved = await saveName({ data: { name: typed, version: me.version } });
      if (!saved.ok) {
        showError(saved.error);
        return;
      }
    }
    if (emailChanged) {
      const sent = await changeEmail({ data: { email: typedEmail } });
      if (!sent.ok) {
        // A name saved first is shown as saved, and its new version is read for the next save.
        if (nameChanged) await router.invalidate();
        showError(sent.error);
        return;
      }
      // The field shows the address as the link went to it.
      setEmail(typedEmail);
    }
    // The frame and this page read the teammate again, so the sidebar shows the new name and
    // this page the email a link went to.
    await router.invalidate();
    toast.success("Account saved");
  };

  return (
    <ActionForm onSubmit={save}>
      <Panel
        title="Account"
        description="How you appear to the team, and where sign-in links go."
        footer={
          <Button
            type="submit"
            size="sm"
            disabled={typed === "" || (!nameChanged && !emailChanged)}
          >
            Save account
          </Button>
        }
      >
        <SettingRow label="Name" htmlFor="account-name">
          <Input
            id="account-name"
            className="h-9 md:max-w-xs"
            autoComplete="name"
            maxLength={NAME_LENGTH}
            disabled={!ready}
            value={name}
            onChange={(event) => setName(event.target.value)}
          />
        </SettingRow>
        <SettingRow
          label="Email"
          htmlFor="account-email"
          description={
            <span className="wrap-anywhere">
              {me.newEmail
                ? `We sent a link to ${me.newEmail}. Until it's opened, you sign in with ${me.email}.`
                : "If you change it, we send a confirmation link to the new address first."}
            </span>
          }
        >
          <Input
            id="account-email"
            type="email"
            className="h-9 md:max-w-xs"
            autoComplete="email"
            disabled={!ready}
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </SettingRow>
      </Panel>
    </ActionForm>
  );
}

function Password() {
  const ready = useHydrated();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");

  const change = async () => {
    const changed = await changePassword({ data: { current, next } });
    if (!changed.ok) {
      showError(changed.error);
      return;
    }
    setCurrent("");
    setNext("");
    toast.success("Password changed");
  };

  return (
    <ActionForm onSubmit={change}>
      <Panel
        title="Password"
        footer={
          <Button
            type="submit"
            size="sm"
            disabled={current === "" || next.length < PASSWORD_LENGTH}
          >
            Change password
          </Button>
        }
      >
        <SettingRow label="Current password" htmlFor="password-current">
          <Input
            id="password-current"
            type="password"
            className="h-9 md:max-w-xs"
            autoComplete="current-password"
            disabled={!ready}
            value={current}
            onChange={(event) => setCurrent(event.target.value)}
          />
        </SettingRow>
        <SettingRow
          label="New password"
          htmlFor="password-new"
          description={`At least ${PASSWORD_LENGTH} characters.`}
        >
          <Input
            id="password-new"
            type="password"
            className="h-9 md:max-w-xs"
            autoComplete="new-password"
            disabled={!ready}
            value={next}
            onChange={(event) => setNext(event.target.value)}
          />
        </SettingRow>
      </Panel>
    </ActionForm>
  );
}

function SignOut() {
  const signOut = useSignOut();
  return (
    <Panel title="Sign out">
      <SettingRow
        label="This browser"
        description="Signing in again takes your email and password."
      >
        <Button variant="outline" size="sm" onClick={signOut}>
          Sign out
        </Button>
      </SettingRow>
    </Panel>
  );
}
