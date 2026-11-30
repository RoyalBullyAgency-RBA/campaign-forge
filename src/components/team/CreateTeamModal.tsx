import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface CreateTeamModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const MAX_LEN = 50;

export function CreateTeamModal({ open, onOpenChange }: CreateTeamModalProps) {
  const { user, refreshProfile } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Team name is required");

      const { data: team, error } = await supabase
        .from("teams")
        .insert({ name: trimmed, owner_id: user.id, max_members: 10 })
        .select()
        .single();
      if (error) throw error;

      const { error: profileErr } = await supabase
        .from("profiles")
        .update({ active_team_id: team.id } as any)
        .eq("id", user.id);
      if (profileErr) throw profileErr;

      return team;
    },
    onSuccess: async () => {
      toast.success("Team created!");
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["team"] });
      onOpenChange(false);
      setName("");
      navigate("/team");
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to create team"),
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <DialogTitle>Create a Team</DialogTitle>
          <DialogDescription>
            Set up a workspace to collaborate with your colleagues.
          </DialogDescription>
        </DialogHeader>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="space-y-4"
        >
          <div className="space-y-2">
            <Label htmlFor="team-name" className="text-sm">Team Name</Label>
            <Input
              id="team-name"
              value={name}
              onChange={(e) => { setName(e.target.value.slice(0, MAX_LEN)); }}
              placeholder="e.g. Acme Marketing"
              required
              autoFocus
              className="bg-muted border-border"
            />
            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>You can invite up to 10 members after creating your team.</span>
              <span>{name.length}/{MAX_LEN}</span>
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { onOpenChange(false); }}>
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={createMutation.isPending || !name.trim()}
              className="gradient-primary text-primary-foreground gap-2"
            >
              {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              Create Team
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
