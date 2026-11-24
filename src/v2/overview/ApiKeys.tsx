import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Section } from "@/v2/components/Page";
import { ErrorMessage, Loading, Status } from "@/v2/components/States";
import { canManageSettings, useApiKeys, useCurrentPerson } from "@/v2/data";

/** Which API keys are connected. Everyone sees it; Owners and Admins get the way to change them. */
export function ApiKeys() {
  const keys = useApiKeys();
  const person = useCurrentPerson().data;

  return (
    <Section
      title="API keys"
      description="Preview: no key is really connected."
      action={
        person && canManageSettings(person.role) ? (
          <Button asChild variant="outline">
            <Link to="/v2/settings/api-keys">Manage API keys</Link>
          </Button>
        ) : null
      }
    >
      {keys.isPending && <Loading what="Checking API keys" />}
      {keys.isError && <ErrorMessage error={keys.error} onRetry={() => void keys.refetch()} />}
      {keys.data && (
        <ul className="flex flex-wrap gap-x-8 gap-y-3">
          {keys.data.map(({ provider, label, connected }) => (
            <li key={provider}>
              <Status tone={connected ? "good" : "missing"}>
                {label}: {connected ? "connected" : "not connected"}
              </Status>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
