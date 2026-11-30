import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Loader2, AlertTriangle } from "lucide-react";
import type { Team, TeamMemberWithProfile } from "@/hooks/useTeam";

interface TransferOwnershipModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  team: Team;
  members: TeamMemberWithProfile[];
}

export function TransferOwnershipModal({ open, onOpenChange, team, members }: TransferOwnershipModalProps) {
  const { user, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [selectedUserId, setSelectedUserId] = useState<string>("");
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!open) {
      setSelectedUserId("");
      setConfirmed(false);
    }
  }, [open]);

  const transferMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      if (!selectedUserId) throw new Error("Select a member");

      // Atomic, owner-only transfer: change owner, add old owner as member,
      // remove new owner's member row — all in one server-side step.
      const { error } = await supabase.rpc("transfer_team_ownership", {
        p_team_id: team.id,
        p_new_owner_id: selectedUserId,
      });
      if (error) throw error;
    },
    onSuccess: async () => {
      toast.success("Ownership transferred.");
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["team"] });
      onOpenChange(false);
      navigate("/team");
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to transfer ownership"),
  });

  const canSubmit = !!selectedUserId && confirmed && !transferMutation.isPending;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <AlertTriangle className="h-5 w-5 text-destructive" />
            Transfer Team Ownership
          </DialogTitle>
          <DialogDescription>
            The selected member will become the new owner with full control of the team. You will become a regular member.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-sm">New Owner</Label>
            {members.length === 0 ? (
              <p className="text-xs text-muted-foreground">
                You need at least one team member before you can transfer ownership.
              </p>
            ) : (
              <Select value={selectedUserId} onValueChange={setSelectedUserId}>
                <SelectTrigger className="bg-muted border-border">
                  <SelectValue placeholder="Select a member" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.user_id} value={m.user_id}>
                      {m.profile?.full_name || m.profile?.email || "Unknown"}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          <label className="flex items-start gap-2 cursor-pointer">
            <Checkbox
              checked={confirmed}
              onCheckedChange={(c) => { setConfirmed(c === true); }}
              className="mt-0.5"
            />
            <span className="text-sm text-foreground">
              I understand this action is permanent and cannot be undone.
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => { onOpenChange(false); }}>
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            disabled={!canSubmit}
            onClick={() => { transferMutation.mutate(); }}
            className="gap-2"
          >
            {transferMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
            Transfer Ownership
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
