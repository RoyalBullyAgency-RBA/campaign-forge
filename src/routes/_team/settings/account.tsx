import { createFileRoute, useHydrated, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { changePassword, NAME_LENGTH, PASSWORD_LENGTH, saveName } from "@/functions/account";
import { showError } from "@/lib/show-error";
import { ActionForm } from "@/ui/action";
import { APP_NAME } from "@/lib/app-name";
import { useMe } from "@/ui/me-context";
import { useSignOut } from "@/ui/use-sign-out";
import { Panel, SettingRow } from "@/ui/page";

// A teammate's own account: how they appear to the team, their password, and signing out.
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

function NameAndEmail() {
  const me = useMe();
  const router = useRouter();
  const ready = useHydrated();
  const [name, setName] = useState(me.name);
  const typed = name.trim();

  const save = async () => {
    const saved = await saveName({ data: { name: typed, version: me.version } });
    if (!saved.ok) {
      showError(saved.error);
      return;
    }
    // The frame and this page read the teammate again, so the sidebar shows the new name.
    await router.invalidate();
    toast.success("Account saved");
  };

  return (
    <ActionForm onSubmit={save}>
      <Panel
        title="Account"
        description="How you appear to the team, and where sign-in links go."
        footer={
          <Button type="submit" size="sm" disabled={typed === "" || typed === me.name}>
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
        <SettingRow label="Email">
          <span className="truncate text-sm">{me.email}</span>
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
