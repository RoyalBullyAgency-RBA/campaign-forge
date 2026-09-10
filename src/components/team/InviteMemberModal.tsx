import { useState, useEffect } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Loader2, CheckCircle2 } from "lucide-react";
import { CopyButton } from "@/components/shared/CopyButton";
import type { Team, TeamMemberWithProfile, PendingInvitation } from "@/hooks/useTeam";

interface InviteMemberModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  team: Team;
  members: TeamMemberWithProfile[];
  pendingInvitations: PendingInvitation[];
}

export function InviteMemberModal({ open, onOpenChange, team, members, pendingInvitations }: InviteMemberModalProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [inviteLink, setInviteLink] = useState<string | null>(null);

  // Reset on open/close
  useEffect(() => {
    if (!open) {
      setEmail("");
      setError(null);
      setInviteLink(null);
    }
  }, [open]);

  const validate = (raw: string): string | null => {
    const normalized = raw.trim().toLowerCase();
    if (!normalized) return "Email is required";
    // active member count is members.length (includes owner via separate logic — here team_members table excludes owner)
    if (members.length >= team.max_members) {
      return `Your team is full (${team.max_members}/${team.max_members} members).`;
    }
    if (pendingInvitations.some((i) => i.email.toLowerCase() === normalized)) {
      return "An invitation to this email is already pending.";
    }
    if (members.some((m) => m.profile?.email?.toLowerCase() === normalized)) {
      return "This person is already a team member.";
    }
    return null;
  };

  const inviteMutation = useMutation({
    mutationFn: async () => {
      if (!user) throw new Error("Not authenticated");
      const normalized = email.trim().toLowerCase();
      const v = validate(normalized);
      if (v) throw new Error(v);

      const { data, error: fnErr } = await supabase.functions.invoke("invite-team-member", {
        body: { team_id: team.id, email: normalized },
      });
      if (fnErr) throw new Error(fnErr.message);
      if ((data as any)?.error) throw new Error((data as any).error);

      const link = (data as any)?.invite_url
        || `${window.location.origin}/accept-invite?token=${(data as any)?.token}`;
      return link as string;
    },
    onSuccess: (link) => {
      setInviteLink(link);
      queryClient.invalidateQueries({ queryKey: ["team", "invitations"] });
      toast.success("Invitation sent!");
    },
    onError: (err: any) => {
      setError(err.message ?? "Failed to send invitation");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    const v = validate(email);
    if (v) {
      setError(v);
      return;
    }
    inviteMutation.mutate();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <DialogTitle>Invite a Team Member</DialogTitle>
          <DialogDescription>
            They'll get access to your team's avatars, products, and campaigns.
          </DialogDescription>
        </DialogHeader>

        {inviteLink ? (
          <div className="space-y-4">
            <div className="flex items-center gap-2 rounded-lg border border-success/30 bg-success/10 p-3">
              <CheckCircle2 className="h-5 w-5 text-success shrink-0" />
              <div>
                <p className="text-sm font-medium text-foreground">Invitation sent!</p>
                <p className="text-xs text-muted-foreground">It expires in 7 days.</p>
              </div>
            </div>
            <div className="space-y-2">
              <Label className="text-xs text-muted-foreground">Or share this link:</Label>
              <div className="flex items-center gap-2">
                <Input
                  readOnly
                  value={inviteLink}
                  className="bg-muted border-border text-xs"
                  onFocus={(e) => e.currentTarget.select()}
                />
                <CopyButton getText={() => inviteLink} />
              </div>
            </div>
            <DialogFooter>
              <Button onClick={() => onOpenChange(false)} className="gradient-primary text-primary-foreground">
                Done
              </Button>
            </DialogFooter>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="invite-email" className="text-sm">Email Address</Label>
              <Input
                id="invite-email"
                type="email"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  if (error) setError(null);
                }}
                placeholder="teammate@company.com"
                required
                autoFocus
                className="bg-muted border-border"
              />
              <p className="text-xs text-muted-foreground">
                An invitation link will be sent to this email. It expires in 7 days.
              </p>
              {error && <p className="text-xs text-destructive">{error}</p>}
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={inviteMutation.isPending || !email.trim()}
                className="gradient-primary text-primary-foreground gap-2"
              >
                {inviteMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                Send Invitation
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
