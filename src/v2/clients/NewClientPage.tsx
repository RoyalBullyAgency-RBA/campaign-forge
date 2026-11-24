import { useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { PageHeader } from "@/v2/components/Page";
import { ErrorMessage } from "@/v2/components/States";
import { emptyClient, useCreateClient } from "@/v2/data";
import { useLeaveGuard } from "@/v2/leave-guard/useLeaveGuard";

export default function NewClientPage() {
  const [stageName, setStageName] = useState("");
  const navigate = useNavigate();
  const create = useCreateClient();
  const release = useLeaveGuard(stageName !== "");

  const save = async (event: FormEvent) => {
    event.preventDefault();
    try {
      const client = await create.mutateAsync({ ...emptyClient(), stageName });
      release();
      navigate(`/v2/clients/${client.id}/details`);
    } catch {
      // create.error is shown below, and the typing stays.
    }
  };

  return (
    <>
      <PageHeader title="Add client" />
      <form onSubmit={(event) => void save(event)} className="grid max-w-md gap-5">
        <div className="grid gap-2">
          <Label htmlFor="stage-name">Stage company name</Label>
          <Input
            id="stage-name"
            value={stageName}
            onChange={(event) => setStageName(event.target.value)}
          />
        </div>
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
