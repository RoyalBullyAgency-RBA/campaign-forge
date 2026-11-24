import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/v2/components/Page";
import { ErrorMessage } from "@/v2/components/States";
import { clientIssues, emptyClient, fieldLabel, useCreateClient } from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";
import { TextField } from "./TextField";

export default function NewClientPage() {
  const [legalName, setLegalName] = useState("");
  const [stageName, setStageName] = useState("");
  const [tried, setTried] = useState(false);
  const navigate = useNavigate();
  const create = useCreateClient();
  const release = useLeaveGuard(legalName !== "" || stageName !== "");

  const draft = { ...emptyClient(), legalName, stageName };
  const issues = clientIssues(draft);

  const save = async (event: FormEvent) => {
    event.preventDefault();
    if (create.isPending) return;
    setTried(true);
    if (issues.length) {
      document.getElementById("legal-name")?.focus();
      return;
    }
    try {
      const client = await create.mutateAsync(draft);
      release();
      navigate(`/v2/clients/${client.id}/details`);
    } catch {
      // create.error is shown below, and the typing stays.
    }
  };

  return (
    <>
      <PageHeader
        title="Add client"
        description="Only one of the two names is needed. Everything else can be filled in later."
      />
      <form noValidate onSubmit={(event) => void save(event)} className="grid max-w-md grid-cols-1 gap-5">
        {/* Typing after the save was sent wouldn't be in it. */}
        <fieldset disabled={create.isPending} className="grid min-w-0 grid-cols-1 gap-5">
          <TextField
            id="legal-name"
            label={fieldLabel("legalName")}
            value={legalName}
            onChange={setLegalName}
            error={tried ? issues[0]?.message : undefined}
          />
          <TextField
            id="stage-name"
            label={fieldLabel("stageName")}
            value={stageName}
            onChange={setStageName}
          />
        </fieldset>
        {create.isError && <ErrorMessage error={create.error} />}
        <div className="flex gap-2">
          <Button type="submit" disabled={create.isPending}>
            Save client
          </Button>
          <Button type="button" variant="outline" onClick={() => navigate("/v2/clients")}>
            Cancel
          </Button>
        </div>
      </form>
    </>
  );
}
