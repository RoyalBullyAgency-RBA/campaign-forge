// PROTOTYPE, throwaway. Only a name is required; you land on Details afterwards.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useStore } from "./store";

export function NewClientDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const { createClient } = useStore();
  const navigate = useNavigate();
  const [name, setName] = useState("");

  const submit = () => {
    const n = name.trim();
    if (!n) return;
    const id = createClient(n);
    setName("");
    onOpenChange(false);
    navigate(`/v2/clients/${id}/details`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New client</DialogTitle>
          <DialogDescription>Only a name is needed. Fill in the rest on the Details page, whenever you have it.</DialogDescription>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="space-y-2"
        >
          <Label htmlFor="new-client-name">Name</Label>
          <Input id="new-client-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Riverside Roofing" />
        </form>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={!name.trim()}>
            Create
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
