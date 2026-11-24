import { useEffect, useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/v2/components/ConfirmDialog";
import { Panel, Section } from "@/v2/components/Page";
import { ErrorMessage, Loading, PreviewOnly, Status } from "@/v2/components/States";
import {
  useApiKeys,
  useConnectKey,
  useDisconnectKey,
  type ApiKeyStatus,
  type KeyProvider,
} from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { showErrors } from "./forms";
import { Result } from "./Result";
import { SecretField } from "./SecretField";

const when = (iso: string) =>
  new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

export default function ApiKeysPage() {
  const keys = useApiKeys();
  const disconnect = useDisconnectKey();
  const [editing, setEditing] = useState<KeyProvider | null>(null);
  const [removing, setRemoving] = useState<ApiKeyStatus | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [result, setResult] = useState("");

  const edit = (provider: KeyProvider) => {
    setResult("");
    setEditing(provider);
  };

  return (
    <div className="grid gap-8">
      <h2 className="sr-only">API keys</h2>
      <PreviewOnly>
        Type a made-up key: it isn't kept or sent, and this page starts over on reload.
      </PreviewOnly>
      <Section
        title="Connections"
        description="Whether each key is connected and when it last changed. The key itself is never shown."
      >
        {!keys.data && keys.isPending && <Loading />}
        {!keys.data && keys.isError && (
          <ErrorMessage error={keys.error} onRetry={() => void keys.refetch()} />
        )}
        <ul className="grid gap-3">
          {keys.data?.map((key) => (
            <li key={key.provider} className="min-w-0">
              <Panel>
                <KeyRow
                  status={key}
                  editing={editing === key.provider}
                  onEdit={() => edit(key.provider)}
                  onRemove={() => {
                    setEditing(null);
                    setResult("");
                    setRemoving(key);
                    setConfirming(true);
                  }}
                  onClose={(done = "") => {
                    setEditing(null);
                    setResult(done);
                  }}
                />
              </Panel>
            </li>
          ))}
        </ul>
        <div className="mt-3">
          <Result>{result}</Result>
        </div>
      </Section>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={`Remove the ${removing?.label} key?`}
        description="It will show as not connected. Nothing is saved."
        confirmLabel="Remove key"
        destructive
        onConfirm={async () => {
          if (!removing) return;
          await disconnect.mutateAsync(removing.provider);
          setResult(`${removing.label} shows as not connected. Nothing was saved.`);
        }}
      />
    </div>
  );
}

type RowProps = {
  status: ApiKeyStatus;
  editing: boolean;
  onEdit: () => void;
  onRemove: () => void;
  onClose: (done?: string) => void;
};

function KeyRow({ status, editing, onEdit, onRemove, onClose }: RowProps) {
  const { label, connected, lastChanged } = status;
  const opener = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  // Closing the form puts the keyboard back where it was, unless it went to another key's form.
  useEffect(() => {
    if (wasEditing.current && !editing && document.activeElement === document.body) {
      opener.current?.focus();
    }
    wasEditing.current = editing;
  }, [editing]);

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">{label}</h3>
          <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1">
            <Status tone={connected ? "good" : "missing"}>
              {connected ? "Connected" : "Not connected"}
            </Status>
            {lastChanged && (
              <span className="text-sm text-muted-foreground">Last changed {when(lastChanged)}</span>
            )}
          </div>
        </div>
        {!editing && (
          <div className="flex flex-wrap gap-2">
            <Button
              ref={opener}
              variant="outline"
              onClick={onEdit}
              aria-label={connected ? `Replace ${label} key` : `Add ${label} key`}
            >
              {connected ? "Replace key" : "Add key"}
            </Button>
            {connected && (
              <Button variant="outline" onClick={onRemove} aria-label={`Remove ${label} key`}>
                Remove key
              </Button>
            )}
          </div>
        )}
      </div>
      {editing && <KeyForm status={status} onClose={onClose} />}
    </>
  );
}

function KeyForm({ status, onClose }: { status: ApiKeyStatus; onClose: (done?: string) => void }) {
  const { provider, label, connected } = status;
  const connect = useConnectKey();
  const input = useRef<HTMLInputElement>(null);
  const [filled, setFilled] = useState(false);
  const [empty, setEmpty] = useState(false);
  const onFilled = useRef((is: boolean) => {
    setFilled(is);
    setEmpty(false);
  }).current;
  useLeaveGuard(filled);

  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!input.current) return;
    if (!input.current.value.trim()) return showErrors(event.currentTarget, () => setEmpty(true));
    // Gone before anything else happens: only which provider goes on from here.
    input.current.value = "";
    onFilled(false);
    try {
      await connect.mutateAsync(provider);
      onClose(`${label} shows as ${connected ? "replaced" : "connected"}. The key wasn't saved.`);
    } catch {
      // connect.error is shown below.
    }
  };

  return (
    <form
      noValidate
      onSubmit={(event) => void save(event)}
      className="mt-4 grid max-w-md gap-5"
    >
      <SecretField
        label={connected ? `New ${label} key` : `${label} key`}
        input={input}
        onFilled={onFilled}
        error={empty ? "Enter the key." : null}
        autoFocus
      />
      {connect.isError && <ErrorMessage error={connect.error} />}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={connect.isPending}>
          Save key
        </Button>
        <Button type="button" variant="outline" onClick={() => onClose()}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
