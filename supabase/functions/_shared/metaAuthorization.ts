// Server-side authorization helpers for Meta connection management.
// Uses a Supabase service-role client but always keys off the authenticated caller id.

import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.49.4";

export interface ConnectionContext {
  id: string;
  user_id: string;
  team_id: string | null;
  allow_team_admin_publishing: boolean;
  status: string;
}

export async function loadConnection(
  admin: SupabaseClient,
  connectionId: string,
): Promise<ConnectionContext | null> {
  const { data, error } = await admin
    .from("meta_connections")
    .select("id, user_id, team_id, allow_team_admin_publishing, status")
    .eq("id", connectionId)
    .maybeSingle();
  if (error || !data) return null;
  return data as ConnectionContext;
}

export async function isTeamOwner(
  admin: SupabaseClient,
  userId: string,
  teamId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("teams")
    .select("owner_id")
    .eq("id", teamId)
    .maybeSingle();
  return !!data && data.owner_id === userId;
}

export async function isActiveTeamAdmin(
  admin: SupabaseClient,
  userId: string,
  teamId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("team_members")
    .select("role, status")
    .eq("team_id", teamId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data && data.status === "active" && data.role === "admin";
}

export async function isActiveTeamMember(
  admin: SupabaseClient,
  userId: string,
  teamId: string,
): Promise<boolean> {
  const { data } = await admin
    .from("team_members")
    .select("status")
    .eq("team_id", teamId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data && data.status === "active";
}

// Who can start a NEW connection for a team: team owner only.
// Individual (team_id null) connections require the calling user to own the connection.
export async function canStartConnection(
  admin: SupabaseClient,
  userId: string,
  teamId: string | null,
): Promise<boolean> {
  if (!teamId) return true;
  return await isTeamOwner(admin, userId, teamId);
}

// Read access: individual owner, any active member of the team, or admin role.
export async function canReadConnection(
  admin: SupabaseClient,
  userId: string,
  conn: ConnectionContext,
): Promise<boolean> {
  if (!conn.team_id) return conn.user_id === userId;
  if (conn.user_id === userId) return true;
  return await isActiveTeamMember(admin, userId, conn.team_id);
}

// Publish/select management: individual owner, team owner, or team admin when flag set.
export async function canManageConnection(
  admin: SupabaseClient,
  userId: string,
  conn: ConnectionContext,
): Promise<boolean> {
  if (!conn.team_id) return conn.user_id === userId;
  if (await isTeamOwner(admin, userId, conn.team_id)) return true;
  if (!conn.allow_team_admin_publishing) return false;
  return await isActiveTeamAdmin(admin, userId, conn.team_id);
}

// Disconnect: individual owner or team owner only. Never team admins.
export async function canDisconnect(
  admin: SupabaseClient,
  userId: string,
  conn: ConnectionContext,
): Promise<boolean> {
  if (!conn.team_id) return conn.user_id === userId;
  return await isTeamOwner(admin, userId, conn.team_id);
}
