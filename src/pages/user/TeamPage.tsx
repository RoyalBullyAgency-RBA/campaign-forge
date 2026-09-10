import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/hooks/useTeam";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Users, UserPlus, Edit2, X, CircleUser, Mail, LogOut, Trash2, ArrowRightLeft, Check, Link2, Copy, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { CreateTeamModal } from "@/components/team/CreateTeamModal";
import { InviteMemberModal } from "@/components/team/InviteMemberModal";
import { TransferOwnershipModal } from "@/components/team/TransferOwnershipModal";
import { ShareableInviteLinkCard } from "@/components/team/ShareableInviteLinkCard";
import { TeamFilesPanel } from "@/components/team/TeamFilesPanel";

function formatRelative(date: string): string {
  const then = new Date(date).getTime();
  const now = Date.now();
  const diff = Math.max(0, now - then);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(date).toLocaleDateString();
}

function formatDate(date: string): string {
  return new Date(date).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

function initials(name: string | null | undefined, email: string | null | undefined): string {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return src.slice(0, 2).toUpperCase();
}

export default function TeamPage() {
  const { user, profile, refreshProfile, activeTeamId, isActiveTeamAdmin } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { ownedTeam, memberTeams, ownedTeamMembers, pendingInvitations, activeTeam, isLoading, refetch } = useTeam();

  const [showCreate, setShowCreate] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [showTransfer, setShowTransfer] = useState(false);
  const [editingName, setEditingName] = useState(false);
  const [nameDraft, setNameDraft] = useState("");
  const [removeMemberId, setRemoveMemberId] = useState<string | null>(null);
  const [cancelInviteId, setCancelInviteId] = useState<string | null>(null);
  const [confirmDisband, setConfirmDisband] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState<string | null>(null);
  const [showInviteLink, setShowInviteLink] = useState(false);
  const [inviteLinkInput, setInviteLinkInput] = useState("");

  const handleSubmitInviteLink = () => {
    const raw = inviteLinkInput.trim();
    if (!raw) {
      toast.error("Please paste your invite link or token");
      return;
    }
    let token: string | null = null;
    try {
      // Try parsing as URL first
      const url = new URL(raw);
      token = url.searchParams.get("token");
    } catch {
      // Not a URL — treat as raw token
      token = raw;
    }
    if (!token) {
      toast.error("Could not find a token in that link");
      return;
    }
    setShowInviteLink(false);
    setInviteLinkInput("");
    navigate(`/accept-invite?token=${encodeURIComponent(token)}`);
  };

  // ---- Mutations
  const updateNameMutation = useMutation({
    mutationFn: async (newName: string) => {
      if (!ownedTeam) return;
      const trimmed = newName.trim();
      if (!trimmed || trimmed === ownedTeam.name) return;
      const { error } = await supabase.from("teams").update({ name: trimmed }).eq("id", ownedTeam.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Team name updated");
      queryClient.invalidateQueries({ queryKey: ["team"] });
      setEditingName(false);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const removeMemberMutation = useMutation({
    mutationFn: async (memberId: string) => {
      const { error } = await supabase.from("team_members").delete().eq("id", memberId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Member removed");
      queryClient.invalidateQueries({ queryKey: ["team", "members"] });
      setRemoveMemberId(null);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const promoteMutation = useMutation({
    mutationFn: async ({ teamId, userId }: { teamId: string; userId: string }) => {
      const { error } = await supabase.rpc("promote_team_member", {
        p_team_id: teamId,
        p_member_user_id: userId,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Member promoted to admin");
      queryClient.invalidateQueries({ queryKey: ["team", "members"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const demoteMutation = useMutation({
    mutationFn: async ({ teamId, userId }: { teamId: string; userId: string }) => {
      const { error } = await supabase.rpc("demote_team_member", {
        p_team_id: teamId,
        p_member_user_id: userId,
      } as any);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Admin demoted to member");
      queryClient.invalidateQueries({ queryKey: ["team", "members"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const cancelInviteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("team_invitations")
        .update({ status: "cancelled" })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Invitation cancelled");
      queryClient.invalidateQueries({ queryKey: ["team", "invitations"] });
      setCancelInviteId(null);
    },
    onError: (err: any) => toast.error(err.message),
  });

  const disbandMutation = useMutation({
    mutationFn: async () => {
      if (!ownedTeam || !user) return;
      const { error } = await supabase
        .from("teams")
        .delete()
        .eq("id", ownedTeam.id)
        .eq("owner_id", user.id);
      if (error) throw error;
      await supabase.from("profiles").update({ active_team_id: null } as any).eq("id", user.id);
    },
    onSuccess: async () => {
      toast.success("Team disbanded");
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["team"] });
      setConfirmDisband(false);
      navigate("/dashboard");
    },
    onError: (err: any) => toast.error(err.message),
  });

  const leaveMutation = useMutation({
    mutationFn: async (teamId: string) => {
      if (!user) return;
      const { error } = await supabase
        .from("team_members")
        .delete()
        .eq("user_id", user.id)
        .eq("team_id", teamId);
      if (error) throw error;
      await supabase.from("profiles").update({ active_team_id: null } as any).eq("id", user.id);
    },
    onSuccess: async () => {
      toast.success("You left the team");
      await refreshProfile();
      queryClient.invalidateQueries({ queryKey: ["team"] });
      setConfirmLeave(null);
      navigate("/dashboard");
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (isLoading) return <LoadingState message="Loading team..." />;

  // Personal is an explicit workspace. Do not fall back to a team merely
  // because the user owns or belongs to one.
  if (activeTeamId === null) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="Personal workspace"
          description="Your personal work is separate from shared team work."
        />
        <div className="glass-panel rounded-xl p-2">
          <EmptyState
            icon={CircleUser}
            title="You’re in Personal"
            description={ownedTeam || memberTeams.length > 0
              ? "Choose a team from the workspace menu when you want to view its members and shared files."
              : "Create a team to collaborate with others, or accept an invitation to join one."}
          />
          {!ownedTeam && (
            <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pb-8">
              <Button onClick={() => setShowCreate(true)} className="gradient-primary text-primary-foreground gap-2">
                <Users className="h-4 w-4" />
                Create a Team
              </Button>
              <Button variant="outline" onClick={() => setShowInviteLink(true)}>
                I have an invite link
              </Button>
            </div>
          )}
        </div>

        <CreateTeamModal open={showCreate} onOpenChange={setShowCreate} />

        <AlertDialog open={showInviteLink} onOpenChange={setShowInviteLink}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Paste your invite link</AlertDialogTitle>
              <AlertDialogDescription>
                Paste the full invite URL (or just the token) you received from your team owner.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Input
              autoFocus
              placeholder="https://.../accept-invite?token=..."
              value={inviteLinkInput}
              onChange={(e) => setInviteLinkInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSubmitInviteLink(); }}
            />
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setInviteLinkInput("")}>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleSubmitInviteLink} className="gradient-primary text-primary-foreground">
                Continue
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // ---------------- STATE A: No team
  if (!activeTeam) {
    return (
      <div className="space-y-6">
        <PageHeader
          title="My Team"
          description="Collaborate with your team on avatars, campaigns, and more."
        />
        <div className="glass-panel rounded-xl p-2">
          <EmptyState
            icon={Users}
            title="You don't have a team yet"
            description="Create a team to collaborate with others, or accept an invitation to join an existing team."
          />
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pb-8">
            <Button
              onClick={() => setShowCreate(true)}
              className="gradient-primary text-primary-foreground gap-2"
            >
              <Users className="h-4 w-4" />
              Create a Team
            </Button>
            <Button variant="outline" onClick={() => setShowInviteLink(true)}>
              I have an invite link
            </Button>
          </div>
        </div>

        <CreateTeamModal open={showCreate} onOpenChange={setShowCreate} />

        <AlertDialog open={showInviteLink} onOpenChange={setShowInviteLink}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Paste your invite link</AlertDialogTitle>
              <AlertDialogDescription>
                Paste the full invite URL (or just the token) you received from your team owner.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Input
              autoFocus
              placeholder="https://.../accept-invite?token=..."
              value={inviteLinkInput}
              onChange={(e) => setInviteLinkInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleSubmitInviteLink(); }}
            />
            <AlertDialogFooter>
              <AlertDialogCancel onClick={() => setInviteLinkInput("")}>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleSubmitInviteLink} className="gradient-primary text-primary-foreground">
                Continue
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // ---------------- STATE B: Owner
  if (ownedTeam && activeTeam.id === ownedTeam.id) {
    const memberCount = ownedTeamMembers.length + 1; // +1 for the owner
    const ownerName = profile?.full_name || user?.email || "You";

    return (
      <div className="space-y-6">
        <PageHeader title="My Team" description="Manage your team, invite members, and configure settings." />

        <ShareableInviteLinkCard teamId={ownedTeam.id} />

        <div className="grid gap-6 lg:grid-cols-2">
          {/* Members Card */}
          <div className="glass-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold text-foreground">Members</h2>
                <Badge variant="secondary" className="text-xs">
                  {memberCount} / {ownedTeam.max_members}
                </Badge>
              </div>
              <Button
                size="sm"
                onClick={() => setShowInvite(true)}
                disabled={memberCount >= ownedTeam.max_members}
                className="gradient-primary text-primary-foreground gap-1.5"
              >
                <UserPlus className="h-3.5 w-3.5" />
                Invite Member
              </Button>
            </div>

            <ul className="space-y-2">
              {/* Owner (you) */}
              <li className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/20 p-3">
                <Avatar className="h-8 w-8">
                  <AvatarImage src={profile?.avatar_url ?? undefined} />
                  <AvatarFallback className="text-xs">{initials(profile?.full_name, user?.email)}</AvatarFallback>
                </Avatar>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground truncate">
                    {ownerName} <span className="text-xs text-muted-foreground">(You — Owner)</span>
                  </p>
                  <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                </div>
              </li>

              {ownedTeamMembers.map((m) => (
                <li key={m.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/10 p-3">
                  <Avatar className="h-8 w-8">
                    <AvatarImage src={m.profile?.avatar_url ?? undefined} />
                    <AvatarFallback className="text-xs">{initials(m.profile?.full_name, m.profile?.email)}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground truncate">
                        {m.profile?.full_name || m.profile?.email || "Unknown user"}
                      </p>
                      <Badge variant={m.role === "admin" ? "default" : "secondary"} className="text-[10px] uppercase">
                        {m.role === "admin" ? "Admin" : "Member"}
                      </Badge>
                    </div>
                    <p className="text-xs text-muted-foreground truncate">
                      {m.profile?.email} · Joined {formatDate(m.joined_at)}
                    </p>
                  </div>
                  {m.role === "admin" ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => demoteMutation.mutate({ teamId: ownedTeam.id, userId: m.user_id })}
                      disabled={demoteMutation.isPending}
                    >
                      Demote
                    </Button>
                  ) : (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => promoteMutation.mutate({ teamId: ownedTeam.id, userId: m.user_id })}
                      disabled={promoteMutation.isPending}
                    >
                      Promote
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setRemoveMemberId(m.id)}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          </div>

          {/* Pending Invitations */}
          <div className="glass-panel rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-semibold text-foreground">Pending Invitations</h2>
              <Badge variant="secondary" className="text-xs">{pendingInvitations.length}</Badge>
            </div>

            {pendingInvitations.length === 0 ? (
              <p className="text-sm text-muted-foreground py-6 text-center">No pending invitations</p>
            ) : (
              <ul className="space-y-2">
                {pendingInvitations.map((inv) => (
                  <li key={inv.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/10 p-3">
                    <div className="rounded-full bg-muted p-2">
                      <Mail className="h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium text-foreground truncate">{inv.email}</p>
                      <p className="text-xs text-muted-foreground">
                        Invited {formatRelative(inv.created_at)} · Expires {formatDate(inv.expires_at)}
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      onClick={() => setCancelInviteId(inv.id)}
                      className="text-muted-foreground hover:text-destructive"
                      aria-label="Cancel invitation"
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <TeamFilesPanel teamId={ownedTeam.id} canManageTeamFiles={true} currentUserId={user?.id ?? null} />





        {/* Team Settings */}
        <div className="glass-panel rounded-xl p-5 space-y-5">
          <h2 className="text-sm font-semibold text-foreground">Team Settings</h2>

          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">Team Name</p>
            {editingName ? (
              <div className="flex items-center gap-2">
                <Input
                  autoFocus
                  value={nameDraft}
                  onChange={(e) => setNameDraft(e.target.value.slice(0, 50))}
                  onBlur={() => updateNameMutation.mutate(nameDraft)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      updateNameMutation.mutate(nameDraft);
                    } else if (e.key === "Escape") {
                      setEditingName(false);
                    }
                  }}
                  className="bg-muted border-border max-w-sm"
                />
                <Button size="icon" variant="ghost" onClick={() => updateNameMutation.mutate(nameDraft)}>
                  <Check className="h-4 w-4" />
                </Button>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <p className="text-base font-medium text-foreground">{ownedTeam.name}</p>
                <Button
                  size="icon"
                  variant="ghost"
                  className="h-7 w-7"
                  onClick={() => {
                    setNameDraft(ownedTeam.name);
                    setEditingName(true);
                  }}
                  aria-label="Edit team name"
                >
                  <Edit2 className="h-3.5 w-3.5 text-muted-foreground" />
                </Button>
              </div>
            )}
          </div>

          {/* Danger Zone */}
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 space-y-3">
            <div>
              <p className="text-sm font-semibold text-destructive">Danger Zone</p>
              <p className="text-xs text-muted-foreground mt-0.5">
                These actions are irreversible. Proceed with caution.
              </p>
            </div>
            <div className="flex flex-col sm:flex-row gap-2">
              <Button
                variant="outline"
                onClick={() => setShowTransfer(true)}
                disabled={ownedTeamMembers.length === 0}
                className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive gap-2"
              >
                <ArrowRightLeft className="h-3.5 w-3.5" />
                Transfer Ownership
              </Button>
              <Button
                variant="destructive"
                onClick={() => setConfirmDisband(true)}
                className="gap-2"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Disband Team
              </Button>
            </div>
          </div>
        </div>

        {/* Modals */}
        <InviteMemberModal
          open={showInvite}
          onOpenChange={setShowInvite}
          team={ownedTeam}
          members={ownedTeamMembers}
          pendingInvitations={pendingInvitations}
        />
        <TransferOwnershipModal
          open={showTransfer}
          onOpenChange={setShowTransfer}
          team={ownedTeam}
          members={ownedTeamMembers}
        />

        {/* Remove member confirmation */}
        <AlertDialog open={!!removeMemberId} onOpenChange={(o) => !o && setRemoveMemberId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove member?</AlertDialogTitle>
              <AlertDialogDescription>
                {(() => {
                  const m = ownedTeamMembers.find((x) => x.id === removeMemberId);
                  const name = m?.profile?.full_name || m?.profile?.email || "this member";
                  return `Remove ${name} from the team? They will lose access to team content.`;
                })()}
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => removeMemberId && removeMemberMutation.mutate(removeMemberId)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Remove
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Cancel invite confirmation */}
        <AlertDialog open={!!cancelInviteId} onOpenChange={(o) => !o && setCancelInviteId(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel invitation?</AlertDialogTitle>
              <AlertDialogDescription>
                This invitation link will no longer work.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Keep</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => cancelInviteId && cancelInviteMutation.mutate(cancelInviteId)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Cancel invite
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Disband confirmation */}
        <AlertDialog open={confirmDisband} onOpenChange={setConfirmDisband}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Disband {ownedTeam.name}?</AlertDialogTitle>
              <AlertDialogDescription>
                All members will be removed. This cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => disbandMutation.mutate()}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                Disband team
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // ---------------- STATE C: Member only (may be Team Admin)
  const team = activeTeam;
  const isAdminOfThisTeam = isActiveTeamAdmin && profile?.active_team_id === team.id;

  return (
    <div className="space-y-6">
      <PageHeader
        title="My Team"
        description={isAdminOfThisTeam ? "Manage members and invitations as a team admin." : "View team details and members."}
      />

      {isAdminOfThisTeam && (
        <>
          <ShareableInviteLinkCard teamId={team.id} />
          <div className="flex justify-end">
            <Button
              size="sm"
              onClick={() => setShowInvite(true)}
              className="gradient-primary text-primary-foreground gap-1.5"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Invite Member
            </Button>
          </div>
        </>
      )}

      <MemberView
        teamId={team.id}
        teamName={team.name}
        ownerId={team.owner_id}
        onLeave={() => setConfirmLeave(team.id)}
      />

      <TeamFilesPanel teamId={team.id} canManageTeamFiles={isActiveTeamAdmin && profile?.active_team_id === team.id} currentUserId={user?.id ?? null} />

      {isAdminOfThisTeam && (
        <InviteMemberModal
          open={showInvite}
          onOpenChange={setShowInvite}
          team={team}
          members={[]}
          pendingInvitations={[]}
        />
      )}

      <AlertDialog open={!!confirmLeave} onOpenChange={(o) => !o && setConfirmLeave(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Leave {team.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              You will no longer have access to shared team resources.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmLeave && leaveMutation.mutate(confirmLeave)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Leave team
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

// ---------- Member view (separate component to query owner + members within own RLS)
function MemberView({
  teamId, teamName, ownerId, onLeave,
}: { teamId: string; teamName: string; ownerId: string; onLeave: () => void }) {
  const queryClient = useQueryClient();
  const { data, isLoading, isError, isFetching, refetch: refetchMembers } = useMembersForTeam(teamId, ownerId);

  const owner = data?.owner;
  const members = data?.members ?? [];

  return (
    <div className="glass-panel rounded-xl p-5 space-y-5">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-lg font-semibold text-foreground">{teamName}</h2>
            <Badge variant="secondary" className="text-xs">Member</Badge>
          </div>
          <div className="flex items-center gap-2 mt-2 text-sm text-muted-foreground">
            <CircleUser className="h-4 w-4" />
            <span>
              {isLoading ? "Loading members…" : `Owned by ${owner?.full_name || owner?.email || "Unknown"}`}
            </span>
          </div>
          {!isLoading && (
            <p className="text-xs text-muted-foreground mt-1">
              You are part of a team with {members.length + 1} members
            </p>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => refetchMembers()}
          disabled={isFetching}
          className="gap-1.5 text-muted-foreground"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {isError && (
        <p className="text-sm text-destructive">
          Couldn't load team members. Use Refresh to try again.
        </p>
      )}

      <ul className="space-y-2">

        {owner && (
          <li className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/20 p-3">
            <Avatar className="h-8 w-8">
              <AvatarImage src={owner.avatar_url ?? undefined} />
              <AvatarFallback className="text-xs">{initials(owner.full_name, owner.email)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">{owner.full_name || owner.email}</p>
              <p className="text-xs text-muted-foreground">Owner</p>
            </div>
          </li>
        )}
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/10 p-3">
            <Avatar className="h-8 w-8">
              <AvatarImage src={m.avatar_url ?? undefined} />
              <AvatarFallback className="text-xs">{initials(m.full_name, m.email)}</AvatarFallback>
            </Avatar>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">{m.full_name || m.email}</p>
            </div>
          </li>
        ))}
      </ul>

      <div className="flex justify-end pt-2 border-t border-border/50">
        <Button variant="outline" onClick={onLeave} className="border-destructive/40 text-destructive hover:bg-destructive/10 hover:text-destructive gap-2">
          <LogOut className="h-3.5 w-3.5" />
          Leave Team
        </Button>
      </div>
    </div>
  );
}

function useMembersForTeam(teamId: string, ownerId: string) {
  return useQuery({
    queryKey: ["team", "memberView", teamId],
    enabled: !!teamId && !!ownerId,
    retry: 1,
    staleTime: 30_000,
    queryFn: async () => {
      const [{ data: ownerProfile }, { data: memberRows }] = await Promise.all([
        supabase.from("profiles").select("id, full_name, email, avatar_url").eq("id", ownerId).maybeSingle(),
        supabase.from("team_members").select("id, user_id").eq("team_id", teamId).eq("status", "active"),
      ]);
      const userIds = (memberRows ?? []).map((r: any) => r.user_id);
      let profiles: any[] = [];
      if (userIds.length > 0) {
        const { data } = await supabase.from("profiles").select("id, full_name, email, avatar_url").in("id", userIds);
        profiles = data ?? [];
      }
      return {
        owner: ownerProfile,
        members: profiles,
      };
    },
  });
}

