import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface Team {
  id: string;
  name: string;
  owner_id: string;
  max_members: number;
  created_at: string;
  updated_at: string;
}

export type TeamMemberRole = "member" | "admin";

export interface TeamMemberWithProfile {
  id: string;
  team_id: string;
  user_id: string;
  invited_by: string | null;
  status: string;
  joined_at: string;
  role: TeamMemberRole;
  profile: {
    id: string;
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  } | null;
}

export interface PendingInvitation {
  id: string;
  team_id: string;
  email: string;
  token: string;
  status: string;
  created_at: string;
  expires_at: string;
}

export function useTeam() {
  const { user, activeTeamId } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  // 1) Owned team (current user is owner)
  const ownedTeamQuery = useQuery({
    queryKey: ["team", "owned", userId],
    enabled: !!userId,
    queryFn: async (): Promise<Team | null> => {
      const { data, error } = await supabase
        .from("teams")
        .select("*")
        .eq("owner_id", userId!)
        .maybeSingle();
      if (error) throw error;
      return (data as Team) ?? null;
    },
  });

  const ownedTeam = ownedTeamQuery.data ?? null;

  // 2) Member teams (rows in team_members not owned by user)
  const memberTeamsQuery = useQuery({
    queryKey: ["team", "memberOf", userId],
    enabled: !!userId,
    queryFn: async (): Promise<Team[]> => {
      const { data: memberRows, error: memberErr } = await supabase
        .from("team_members")
        .select("team_id")
        .eq("user_id", userId!)
        .eq("status", "active");
      if (memberErr) throw memberErr;
      const teamIds = (memberRows ?? []).map((r) => r.team_id);
      if (teamIds.length === 0) return [];
      const { data: teams, error: teamsErr } = await supabase
        .from("teams")
        .select("*")
        .in("id", teamIds);
      if (teamsErr) throw teamsErr;
      // Exclude any team the user owns (defensive)
      return (teams as Team[]).filter((t) => t.owner_id !== userId);
    },
  });

  // 3) Owned team members (with joined profiles)
  const ownedTeamMembersQuery = useQuery({
    queryKey: ["team", "members", ownedTeam?.id],
    enabled: !!ownedTeam?.id,
    queryFn: async (): Promise<TeamMemberWithProfile[]> => {
      const { data: memberRows, error } = await supabase
        .from("team_members")
        .select("*")
        .eq("team_id", ownedTeam!.id)
        .eq("status", "active")
        .order("joined_at", { ascending: true });
      if (error) throw error;

      const userIds = (memberRows ?? []).map((m) => m.user_id);
      if (userIds.length === 0) return [];

      const { data: profiles, error: profileErr } = await supabase
        .from("profiles")
        .select("id, full_name, email, avatar_url")
        .in("id", userIds);
      if (profileErr) throw profileErr;

      const profileMap = new Map((profiles ?? []).map((p) => [p.id, p]));
      return (memberRows ?? []).map((m) => ({
        ...(m as any),
        profile: profileMap.get(m.user_id) ?? null,
      })) as TeamMemberWithProfile[];
    },
  });

  // 4) Pending invitations for the owned team
  const pendingInvitationsQuery = useQuery({
    queryKey: ["team", "invitations", ownedTeam?.id],
    enabled: !!ownedTeam?.id,
    queryFn: async (): Promise<PendingInvitation[]> => {
      const { data, error } = await supabase
        .from("team_invitations")
        .select("*")
        .eq("team_id", ownedTeam!.id)
        .eq("status", "pending")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as PendingInvitation[]) ?? [];
    },
  });

  // Derived: active team
  const memberTeams = memberTeamsQuery.data ?? [];
  const isActiveTeamOwner = !!ownedTeam && activeTeamId === ownedTeam.id;
  const activeTeam: Team | null =
    (ownedTeam && ownedTeam.id === activeTeamId ? ownedTeam : null) ??
    memberTeams.find((t) => t.id === activeTeamId) ??
    null;

  const refetch = () => {
    queryClient.invalidateQueries({ queryKey: ["team"] });
  };

  // Only the two top-level lookups gate the page shell. Member/invitation lists
  // render their own inline loading so a slow sub-query can never freeze the page.
  const isLoading = ownedTeamQuery.isLoading || memberTeamsQuery.isLoading;


  return {
    ownedTeam,
    memberTeams,
    ownedTeamMembers: ownedTeamMembersQuery.data ?? [],
    pendingInvitations: pendingInvitationsQuery.data ?? [],
    isActiveTeamOwner,
    activeTeam,
    refetch,
    isLoading,
  };
}
