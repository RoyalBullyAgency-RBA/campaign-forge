import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/v2/components/ConfirmDialog";
import { PageHeader } from "@/v2/components/Page";
import { NeverDisplayedMark } from "@/v2/components/States";
import { displayName, NEVER_DISPLAYED, tabFrom, useDeleteClient } from "@/v2/data";
import { useRouteClient } from "@/v2/layout/useRouteClient";
import { DetailTabs } from "./DetailTabs";
import { FieldValue } from "./FieldValue";

export default function DetailsPage() {
  const client = useRouteClient();
  const [search] = useSearchParams();
  const tab = tabFrom(search.get("tab"));
  const navigate = useNavigate();
  const remove = useDeleteClient();
  const [deleting, setDeleting] = useState(false);
  const name = displayName(client);

  return (
    <>
      <PageHeader
        title="Details"
        documentTitle={`${tab.label} | Details | ${name}`}
        actions={
          <>
            <Button asChild>
              <Link to={`edit?tab=${tab.key}`}>Edit</Link>
            </Button>
            <Button variant="outline" onClick={() => setDeleting(true)}>
              Delete
            </Button>
          </>
        }
      />
      <DetailTabs current={tab} />
      <div className="divide-y text-sm">
        {tab.fields.map((field) => (
          <div
            key={field.key}
            role="group"
            aria-labelledby={`label-${field.key}`}
            className="grid grid-cols-1 gap-x-10 gap-y-2 py-5 first:pt-0 lg:grid-cols-[15rem_minmax(0,1fr)]"
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                <span id={`label-${field.key}`} className="font-medium">
                  {field.label}
                </span>
                {field.neverDisplayed && (
                  <NeverDisplayedMark>{NEVER_DISPLAYED}</NeverDisplayedMark>
                )}
              </div>
              {field.help && <p className="mt-1 text-muted-foreground">{field.help}</p>}
            </div>
            <div className="min-w-0">
              <FieldValue client={client} field={field} />
            </div>
          </div>
        ))}
      </div>
      <ConfirmDialog
        open={deleting}
        onOpenChange={setDeleting}
        title={`Delete ${name}?`}
        description="Its details and images are deleted too. This can't be undone."
        confirmLabel="Delete client"
        destructive
        onConfirm={async () => {
          await remove.mutateAsync(client.id);
          navigate("/v2/clients", { replace: true });
        }}
      />
    </>
  );
}
