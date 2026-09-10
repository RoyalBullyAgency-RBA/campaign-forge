import { createContext, useContext, useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import type { User, Session } from "@supabase/supabase-js";

type Role = "admin" | "user";

export interface NotificationPreferences {
  campaign_complete: boolean;
  campaign_failed: boolean;
  weekly_summary: boolean;
  team_member_avatar: boolean;
  team_member_campaign: boolean;
  team_asset_shared: boolean;
  team_invitation: boolean;
}

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: Role;
  avatar_url: string | null;
  notification_preferences: NotificationPreferences;
  active_team_id: string | null;
}

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: Role;
  isAuthenticated: boolean;
  isLoading: boolean;
  activeTeamId: string | null;
  isActiveTeamOwner: boolean;
  isActiveTeamAdmin: boolean;
  canManageActiveTeam: boolean;
  canOwnActiveTeam: boolean;
  setActiveTeam: (teamId: string | null) => Promise<void>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  session: null,
  profile: null,
  role: "user",
  isAuthenticated: false,
  isLoading: true,
  activeTeamId: null,
  isActiveTeamOwner: false,
  isActiveTeamAdmin: false,
  canManageActiveTeam: false,
  canOwnActiveTeam: false,
  setActiveTeam: async () => {},
  signOut: async () => {},
  refreshProfile: async () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [activeTeamId, setActiveTeamId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isActiveTeamOwner, setIsActiveTeamOwner] = useState(false);
  const [isActiveTeamAdmin, setIsActiveTeamAdmin] = useState(false);
  const queryClient = useQueryClient();

  const recomputeTeamFlags = async (userId: string, activeTeamId: string | null) => {
    if (!activeTeamId) {
      setIsActiveTeamOwner(false);
      setIsActiveTeamAdmin(false);
      return;
    }
    try {
      const [{ data: team }, { data: membership }] = await Promise.all([
        supabase
          .from("teams")
          .select("id")
          .eq("id", activeTeamId)
          .eq("owner_id", userId)
          .maybeSingle(),
        supabase
          .from("team_members")
          .select("role,status")
          .eq("team_id", activeTeamId)
          .eq("user_id", userId)
          .eq("status", "active")
          .maybeSingle(),
      ]);
      setIsActiveTeamOwner(!!team);
      setIsActiveTeamAdmin(!team && (membership as any)?.role === "admin");

      // Self-heal: the active team no longer exists (disbanded) or the user is no
      // longer a member of it — clear the stale pointer instead of leaving the app
      // referencing a team it cannot read.
      if (!team && !membership) {
        await supabase.from("profiles").update({ active_team_id: null } as any).eq("id", userId);
        setProfile((prev) => (prev ? { ...prev, active_team_id: null } : prev));
        setActiveTeamId(null);
      }
    } catch {
      // Never let a slow or failed permission lookup freeze the workspace switch.
      setIsActiveTeamOwner(false);
      setIsActiveTeamAdmin(false);
    }
  };



  const fetchProfile = async (userId: string) => {
    const { data, error } = await supabase
      .from("profiles")
      .select("id, email, full_name, role, avatar_url, notification_preferences, active_team_id")
      .eq("id", userId)
      .single();

    if (!error && data) {
      const defaults: NotificationPreferences = {
        campaign_complete: true,
        campaign_failed: true,
        weekly_summary: false,
        team_member_avatar: true,
        team_member_campaign: true,
        team_asset_shared: true,
        team_invitation: true,
      };
      setProfile({
        ...(data as any),
        notification_preferences: {
          ...defaults,
          ...((data as any).notification_preferences ?? {}),
        },
      } as Profile);
      setActiveTeamId((data as any).active_team_id ?? null);

      await recomputeTeamFlags(userId, (data as any).active_team_id ?? null);
    }
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, newSession) => {
        setSession(newSession);
        setUser(newSession?.user ?? null);

        if (newSession?.user) {
          if (event === "TOKEN_REFRESHED") {
            return;
          }
          setTimeout(async () => {
            await fetchProfile(newSession.user.id);
            setIsLoading(false);
          }, 0);
        } else {
          setProfile(null);
          setActiveTeamId(null);
          setIsActiveTeamOwner(false);
          setIsActiveTeamAdmin(false);
          setIsLoading(false);
        }
      }
    );

    return () => subscription.unsubscribe();
  }, []);

  const signOut = async () => {
    await supabase.auth.signOut();
    setUser(null);
    setSession(null);
    setProfile(null);
    setActiveTeamId(null);
    setIsActiveTeamOwner(false);
    setIsActiveTeamAdmin(false);
    // Drop every cached row (chats, assets, campaigns) from memory on sign-out.
    queryClient.clear();
  };


  const refreshProfile = async () => {
    if (user) await fetchProfile(user.id);
  };

  const setActiveTeam = async (teamId: string | null) => {
    if (!user) return;
    const previousTeamId = activeTeamId;
    if (previousTeamId === teamId) return;

    // Switch the workspace in the UI immediately, then persist. A slow network
    // must never leave the app sitting on a spinner.
    setProfile((prev) => (prev ? { ...prev, active_team_id: teamId } : prev));
    setActiveTeamId(teamId);
    setIsActiveTeamOwner(false);
    setIsActiveTeamAdmin(false);
    queryClient.removeQueries({ predicate: (q) => q.getObserversCount() === 0 });
    queryClient.invalidateQueries({ refetchType: "active" });

    const { error } = await supabase
      .from("profiles")
      .update({ active_team_id: teamId })
      .eq("id", user.id);

    if (error) {
      // Roll back to the previous workspace so the UI matches what is stored.
      setProfile((prev) => (prev ? { ...prev, active_team_id: previousTeamId } : prev));
      setActiveTeamId(previousTeamId);
      void recomputeTeamFlags(user.id, previousTeamId);
      queryClient.invalidateQueries({ refetchType: "active" });
      throw error;
    }

    void recomputeTeamFlags(user.id, teamId);
  };


  const canManageActiveTeam = isActiveTeamOwner || isActiveTeamAdmin;
  const canOwnActiveTeam = isActiveTeamOwner;

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        profile,
        role: (profile?.role as Role) ?? "user",
        isAuthenticated: !!session,
        isLoading,
        activeTeamId,
        isActiveTeamOwner,
        isActiveTeamAdmin,
        canManageActiveTeam,
        canOwnActiveTeam,
        setActiveTeam,
        signOut,
        refreshProfile,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
