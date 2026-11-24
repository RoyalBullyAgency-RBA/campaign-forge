import { Link } from "react-router-dom";
import { PageHeader, Section } from "@/v2/components/Page";
import { Status } from "@/v2/components/States";
import { completeness, displayName, type Field } from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";
import { FieldNames } from "./FieldNames";

export default function ClientOverviewPage() {
  const client = useRouteClient();
  const tabs = completeness(client);
  const filledCount = tabs.reduce((sum, { filled }) => sum + filled.length, 0);
  const total = tabs.reduce((sum, { tab }) => sum + tab.fields.length, 0);
  const counted = `${filledCount} of ${total} filled`;

  return (
    <>
      <PageHeader
        title={displayName(client)}
        documentTitle={`Overview | ${displayName(client)}`}
        description={
          filledCount === total ? <Status tone="good">Nothing missing. {counted}</Status> : counted
        }
      />
      {tabs.map(({ tab, filled, missing }) => (
        <Section
          key={tab.key}
          title={tab.label}
          description={`${filled.length} of ${tab.fields.length} filled`}
          action={
            <Link
              to={`/v2/clients/${client.id}/details?tab=${tab.key}`}
              className="inline-flex min-h-10 items-center rounded-sm text-sm underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              Open {tab.label}
            </Link>
          }
        >
          <div className="space-y-5">
            <Fields label="Missing" fields={missing} />
            <Fields label="Filled" fields={filled} />
          </div>
        </Section>
      ))}
    </>
  );
}

function Fields({ label, fields }: { label: "Missing" | "Filled"; fields: Field[] }) {
  if (fields.length === 0) return null;
  return (
    <div className="grid gap-x-6 gap-y-2 sm:grid-cols-[6rem_minmax(0,1fr)]">
      <div className="flex items-start text-muted-foreground">
        <Status tone={label === "Filled" ? "good" : "missing"}>{label}</Status>
      </div>
      <FieldNames label={label} fields={fields} />
    </div>
  );
}
