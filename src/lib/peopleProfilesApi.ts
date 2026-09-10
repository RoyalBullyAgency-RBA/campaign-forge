import { supabase } from "@/integrations/supabase/client";

/**
 * Client access layer for People Profiles (Phase 3 UI).
 *
 * Reads go straight to the database and are protected by RLS: only active
 * members of the owning team can select rows, and imported data is read-only
 * for every client role. All privileged actions (connect / rotate / sync /
 * disconnect) go through the Phase 2 Edge Function — React never touches the
 * credential tables.
 */

export const PEOPLE_PROFILE_FILE_ORDER = [
  "00-start-here.md",
  "01-personal-background.md",
  "02-writing-style.md",
  "03-speaking-style.md",
  "04-examples.md",
  "05-accuracy-notes.md",
] as const;

export const PEOPLE_PROFILE_FILE_LABELS: Record<string, string> = {
  "00-start-here.md": "Start here",
  "01-personal-background.md": "Personal background",
  "02-writing-style.md": "Writing style",
  "03-speaking-style.md": "Speaking style",
  "04-examples.md": "Examples",
  "05-accuracy-notes.md": "Accuracy notes",
};

export interface PeopleConnectionSummary {
  id: string;
  team_id: string;
  provider: string;
  status: string;
  token_prefix: string | null;
  last_synced_at: string | null;
  last_checked_at: string | null;
  last_error_code: string | null;
}

export interface PeopleConnectionStatus {
  connected: boolean;
  connection: PeopleConnectionSummary | null;
  profile_count?: number;
  active_profile_count?: number;
  sync?: Record<string, unknown>;
}

export type ProfileStatus = "ready" | "update_available" | "unavailable" | "connection_issue";

export interface PeopleProfileListItem {
  id: string;
  display_name: string;
  availability: string;
  current_version: number | null;
  latest_version: number | null;
  last_seen_at: string | null;
  updated_at: string;
  status: ProfileStatus;
}

export interface PeopleProfileDetail {
  id: string;
  display_name: string;
  availability: string;
  allow_output_retention: boolean;
  last_consent_updated_at: string | null;
  last_seen_at: string | null;
  updated_at: string;
  status: ProfileStatus;
  current_version: {
    id: string;
    version: number;
    schema_version: number;
    published_at: string | null;
    imported_at: string;
  } | null;
  latest_version: number | null;
  files: Array<{ filename: string; content: string }>;
}

function connectionIssue(connectionStatus: string | null | undefined) {
  return connectionStatus === "revoked" || connectionStatus === "error";
}

function deriveStatus(
  availability: string,
  currentVersion: number | null,
  latestVersion: number | null,
  connectionStatus: string | null | undefined,
): ProfileStatus {
  if (availability !== "active" || currentVersion === null) return "unavailable";
  if (connectionIssue(connectionStatus)) return "connection_issue";
  if (latestVersion !== null && latestVersion > currentVersion) return "update_available";
  return "ready";
}

/** Safe connection metadata for the active team. Any active member may read it. */
export async function fetchConnectionStatus(teamId: string): Promise<PeopleConnectionStatus> {
  const { data, error } = await supabase.functions.invoke("people-cloner-connection", {
    body: { action: "status", team_id: teamId },
  });
  if (error) throw new Error(readableFunctionError(error, data));
  return data as PeopleConnectionStatus;
}

export async function connectPeopleCloner(
  teamId: string,
  credential: string,
  rotate = false,
): Promise<PeopleConnectionStatus> {
  const { data, error } = await supabase.functions.invoke("people-cloner-connection", {
    body: { action: rotate ? "rotate" : "connect", team_id: teamId, credential },
  });
  if (error) throw new Error(readableFunctionError(error, data));
  return data as PeopleConnectionStatus;
}

export async function syncPeopleCloner(teamId: string): Promise<PeopleConnectionStatus> {
  const { data, error } = await supabase.functions.invoke("people-cloner-connection", {
    body: { action: "sync", team_id: teamId },
  });
  if (error) throw new Error(readableFunctionError(error, data));
  return data as PeopleConnectionStatus;
}

export async function disconnectPeopleCloner(teamId: string): Promise<{ notice?: string }> {
  const { data, error } = await supabase.functions.invoke("people-cloner-connection", {
    body: { action: "disconnect", team_id: teamId },
  });
  if (error) throw new Error(readableFunctionError(error, data));
  return (data ?? {}) as { notice?: string };
}

/** Edge Function errors are already sanitized server-side; surface them plainly. */
function readableFunctionError(error: unknown, data: unknown): string {
  const fromBody = (data as { error?: string } | null)?.error;
  if (fromBody) return fromBody;
  const message = (error as { message?: string })?.message;
  if (!message || /non-2xx/i.test(message)) {
    return "The request could not be completed. Please try again.";
  }
  return message;
}

export async function fetchPeopleProfiles(
  teamId: string,
  connectionStatus: string | null | undefined,
): Promise<PeopleProfileListItem[]> {
  const { data, error } = await supabase
    .from("people_profiles")
    .select("id, display_name, availability, current_version_id, last_seen_at, updated_at")
    .eq("team_id", teamId)
    .order("display_name", { ascending: true });
  if (error) throw error;

  const rows = data ?? [];
  if (rows.length === 0) return [];

  const { data: versions, error: vErr } = await supabase
    .from("people_profile_versions")
    .select("id, people_profile_id, version")
    .in("people_profile_id", rows.map((r) => r.id));
  if (vErr) throw vErr;

  const latestByProfile = new Map<string, number>();
  const versionById = new Map<string, number>();
  for (const v of versions ?? []) {
    versionById.set(v.id, v.version);
    const prev = latestByProfile.get(v.people_profile_id) ?? -Infinity;
    if (v.version > prev) latestByProfile.set(v.people_profile_id, v.version);
  }

  return rows.map((r) => {
    const current = r.current_version_id ? versionById.get(r.current_version_id) ?? null : null;
    const latest = latestByProfile.get(r.id) ?? null;
    return {
      id: r.id,
      display_name: r.display_name,
      availability: r.availability,
      current_version: current,
      latest_version: latest,
      last_seen_at: r.last_seen_at,
      updated_at: r.updated_at,
      status: deriveStatus(r.availability, current, latest, connectionStatus),
    };
  });
}

export async function fetchPeopleProfileDetail(
  profileId: string,
  connectionStatus: string | null | undefined,
): Promise<PeopleProfileDetail | null> {
  const { data, error } = await supabase
    .from("people_profiles")
    .select(
      "id, display_name, availability, allow_output_retention, last_consent_updated_at, last_seen_at, updated_at, current_version_id",
    )
    .eq("id", profileId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: versions, error: vErr } = await supabase
    .from("people_profile_versions")
    .select("id, version, schema_version, published_at, imported_at")
    .eq("people_profile_id", data.id)
    .order("version", { ascending: false });
  if (vErr) throw vErr;

  const latest = versions?.[0]?.version ?? null;
  const currentRow = versions?.find((v) => v.id === data.current_version_id) ?? null;

  let files: Array<{ filename: string; content: string }> = [];
  if (currentRow) {
    const { data: fileRows, error: fErr } = await supabase
      .from("people_profile_files")
      .select("filename, content")
      .eq("people_profile_version_id", currentRow.id);
    if (fErr) throw fErr;
    const order = PEOPLE_PROFILE_FILE_ORDER as readonly string[];
    files = (fileRows ?? [])
      .slice()
      .sort((a, b) => order.indexOf(a.filename) - order.indexOf(b.filename));
  }

  return {
    id: data.id,
    display_name: data.display_name,
    availability: data.availability,
    allow_output_retention: data.allow_output_retention,
    last_consent_updated_at: data.last_consent_updated_at,
    last_seen_at: data.last_seen_at,
    updated_at: data.updated_at,
    current_version: currentRow,
    latest_version: latest,
    status: deriveStatus(data.availability, currentRow?.version ?? null, latest, connectionStatus),
    files,
  };
}

export const PROFILE_STATUS_LABELS: Record<ProfileStatus, string> = {
  ready: "Ready",
  update_available: "Update available",
  unavailable: "Unavailable",
  connection_issue: "Connection issue",
};

export const CONNECTION_ERROR_HINTS: Record<string, string> = {
  unauthorized: "People Cloner rejected the stored token. Create a new token and reconnect.",
  credential_unavailable: "The stored token could not be read. Reconnect the integration.",
  credential_storage_failed: "The token could not be stored securely. Try connecting again.",
  too_many_people: "This People Cloner account has more profiles than one sync can import.",
  invalid_schema: "A profile came back in an unexpected shape. Ask the participant to republish it.",
  timeout: "People Cloner did not respond in time. The last successful import is still in use.",
  rate_limited: "People Cloner is rate limiting requests. Try syncing again shortly.",
};

/* ------------------------------------------------------------------ *
 * Campaign selection + immutable version pinning (Phase 4)
 * ------------------------------------------------------------------ */

export interface SelectableProfile {
  id: string;
  display_name: string;
  current_version_id: string;
  current_version: number;
}

/**
 * Ready profiles that a campaign may pin: active availability, an imported
 * current version, and a healthy connection. RLS scopes rows to the team.
 */
export async function fetchSelectablePeopleProfiles(
  teamId: string,
  connectionStatus: string | null | undefined,
): Promise<SelectableProfile[]> {
  if (connectionIssue(connectionStatus)) return [];

  const { data, error } = await supabase
    .from("people_profiles")
    .select("id, display_name, availability, current_version_id")
    .eq("team_id", teamId)
    .eq("availability", "active")
    .order("display_name", { ascending: true });
  if (error) throw error;

  const rows = (data ?? []).filter((r) => !!r.current_version_id);
  if (rows.length === 0) return [];

  const { data: versions, error: vErr } = await supabase
    .from("people_profile_versions")
    .select("id, version")
    .in("id", rows.map((r) => r.current_version_id as string));
  if (vErr) throw vErr;

  const versionById = new Map((versions ?? []).map((v) => [v.id, v.version]));
  return rows
    .filter((r) => versionById.has(r.current_version_id as string))
    .map((r) => ({
      id: r.id,
      display_name: r.display_name,
      current_version_id: r.current_version_id as string,
      current_version: versionById.get(r.current_version_id as string)!,
    }));
}

export interface CampaignProfilePin {
  version_id: string;
  version: number;
  profile_id: string;
  display_name: string;
  availability: string;
  current_version_id: string | null;
  latest_version: number | null;
}

/**
 * Resolve the campaign's pinned version. Returns null when the pin is no longer
 * readable (cross-team, deleted, or access lost) — the caller treats that as
 * "source unavailable" and blocks generation.
 */
export async function fetchCampaignProfilePin(
  versionId: string,
): Promise<CampaignProfilePin | null> {
  const { data, error } = await supabase
    .from("people_profile_versions")
    .select("id, version, people_profile_id")
    .eq("id", versionId)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: profile, error: pErr } = await supabase
    .from("people_profiles")
    .select("id, display_name, availability, current_version_id")
    .eq("id", data.people_profile_id)
    .maybeSingle();
  if (pErr) throw pErr;
  if (!profile) return null;

  let latest: number | null = null;
  if (profile.current_version_id) {
    const { data: cur } = await supabase
      .from("people_profile_versions")
      .select("version")
      .eq("id", profile.current_version_id)
      .maybeSingle();
    latest = cur?.version ?? null;
  }

  return {
    version_id: data.id,
    version: data.version,
    profile_id: profile.id,
    display_name: profile.display_name,
    availability: profile.availability,
    current_version_id: profile.current_version_id,
    latest_version: latest,
  };
}

/**
 * Server-validated repin. The database rejects the change once generation has
 * produced assets, and rejects any version the caller may not use.
 */
export async function setCampaignProfileVersion(campaignId: string, versionId: string | null) {
  const { error } = await (supabase as any).rpc("campaign_set_people_profile_version", {
    p_campaign_id: campaignId,
    p_version_id: versionId,
  });
  if (error) throw new Error(error.message);
}
