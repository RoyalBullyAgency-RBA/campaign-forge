// Adding a client: only its name, then its Profile opens for the rest. The switcher and the
// Clients page both open it.
import { useNavigate, useRouter } from "@tanstack/react-router";
import { useId, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { addClient, CLIENT_NAME_LENGTH } from "@/functions/clients";

import { ActionForm } from "./action";

export function NewClientDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const id = useId();
  const router = useRouter();
  const navigate = useNavigate();
  const [name, setName] = useState("");

  const close = (opened: boolean) => {
    onOpenChange(opened);
    if (!opened) setName("");
  };

  const create = async () => {
    const client = await addClient({ data: { name } });
    // The frame lists every client: read them again, so it has this one when its Profile opens.
    await router.invalidate();
    close(false);
    await navigate({ to: "/clients/$client/profile", params: { client } });
  };

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>
            Only a name is needed now. You add the rest on the client&apos;s profile.
          </DialogDescription>
        </DialogHeader>
        <ActionForm onSubmit={create} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor={id}>Client name</Label>
            <Input
              id={id}
              value={name}
              maxLength={CLIENT_NAME_LENGTH}
              autoComplete="off"
              onChange={(event) => setName(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => close(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={name.trim() === ""}>
              Create client
            </Button>
          </DialogFooter>
        </ActionForm>
      </DialogContent>
    </Dialog>
  );
}
