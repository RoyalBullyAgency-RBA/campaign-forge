import { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Loader2, Link2, RefreshCw, Unlink, AlertTriangle, Facebook, Instagram, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { Link, useSearchParams } from "react-router-dom";

interface MetaAccountRow {
  id: string;
  platform: "facebook_page" | "instagram" | string;
  account_name: string;
  username: string | null;
  profile_picture_url: string | null;
  can_publish: boolean;
  is_selected: boolean;
  status: string;
  tasks: string[];
}

interface MetaConnectionRow {
  id: string;
  status: string;
  meta_display_name: string | null;
  granted_scopes: string[];
  declined_scopes: string[];
  last_validated_at: string | null;
  token_expires_at: string | null;
  team_id: string | null;
  user_id: string;
  allow_team_admin_publishing: boolean;
}

const CALLBACK_MESSAGES: Record<string, { kind: "success" | "error" | "warning"; msg: string }> = {
  connected: { kind: "success", msg: "Meta connected. Select the destinations you want to publish to." },
  denied: { kind: "warning", msg: "Meta connection cancelled: you declined the permission dialog." },
  invalid_request: { kind: "error", msg: "The Meta callback was invalid. Please try connecting again." },
  state_invalid: { kind: "error", msg: "That connection link has expired or was tampered with. Please retry." },
  state_replay: { kind: "error", msg: "That connection link was already used. Please start a new connection." },
  state_expired: { kind: "error", msg: "The connection link expired. Please retry." },
  state_lock_failed: { kind: "error", msg: "Could not lock the connection request. Please retry." },
  not_team_owner: { kind: "error", msg: "Only the team owner can complete this connection." },
  token_exchange_failed: { kind: "error", msg: "Meta refused to complete the sign-in. Please retry." },
  identity_failed: { kind: "error", msg: "Meta did not return your identity. Please retry." },
  permissions_failed: { kind: "error", msg: "Could not read Meta permissions. Please retry." },
  accounts_failed: { kind: "error", msg: "Could not discover your Pages. Please retry." },
  save_failed: { kind: "error", msg: "Could not save the Meta connection. Please retry." },
  error: { kind: "error", msg: "Meta returned an error. Please try again." },
};

export function MetaConnectionsSection() {
  const { user, activeTeamId, isActiveTeamOwner, isActiveTeamAdmin } = useAuth();
  const [loading, setLoading] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingSelection, setSavingSelection] = useState<string | null>(null);
  const [savingAdminFlag, setSavingAdminFlag] = useState(false);
  const [disconnectOpen, setDisconnectOpen] = useState(false);
  const [connection, setConnection] = useState<MetaConnectionRow | null>(null);
  const [accounts, setAccounts] = useState<MetaAccountRow[]>([]);
  const [teamOwnerId, setTeamOwnerId] = useState<string | null>(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const inTeamContext = !!activeTeamId;
  const isTeamOwnerHere = inTeamContext && isActiveTeamOwner;

  const canConnect = !inTeamContext || isTeamOwnerHere;
  const canManage = !!connection && (
    !connection.team_id
      ? connection.user_id === user?.id
      : (teamOwnerId === user?.id) ||
        (!!connection.allow_team_admin_publishing && isActiveTeamAdmin)
  );
  const canDisconnect = !!connection && (
    !connection.team_id ? connection.user_id === user?.id : teamOwnerId === user?.id
  );

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      let q = supabase.from("meta_connections")
        .select("id, status, meta_display_name, granted_scopes, declined_scopes, last_validated_at, token_expires_at, team_id, user_id, allow_team_admin_publishing")
        .neq("status", "disconnected")
        .order("created_at", { ascending: false })
        .limit(1);
      q = activeTeamId ? q.eq("team_id", activeTeamId) : q.is("team_id", null).eq("user_id", user.id);
      const { data: conn } = await q.maybeSingle();

      if (activeTeamId) {
        const { data: team } = await supabase.from("teams").select("owner_id").eq("id", activeTeamId).maybeSingle();
        setTeamOwnerId((team?.owner_id as string) ?? null);
      } else {
        setTeamOwnerId(null);
      }

      setConnection((conn as MetaConnectionRow | null) ?? null);
      if (conn?.id) {
        const { data: rows } = await supabase.from("meta_accounts")
          .select("id, platform, account_name, username, profile_picture_url, can_publish, is_selected, status, tasks, facebook_page_id")
          .eq("connection_id", conn.id)
          .order("platform", { ascending: true })
          .order("account_name", { ascending: true });
        setAccounts((rows as MetaAccountRow[] | null) ?? []);
      } else {
        setAccounts([]);
      }
    } finally {
      setLoading(false);
    }
  }, [user, activeTeamId]);

  useEffect(() => { load(); }, [load]);

  // Handle ?meta=... query params from OAuth callback
  useEffect(() => {
    const code = searchParams.get("meta");
    if (!code) return;
    const entry = CALLBACK_MESSAGES[code] ?? { kind: "error" as const, msg: `Meta returned: ${code}` };
    if (entry.kind === "success") toast.success(entry.msg);
    else if (entry.kind === "warning") toast.warning(entry.msg);
    else toast.error(entry.msg);
    const next = new URLSearchParams(searchParams);
    next.delete("meta");
    next.delete("connection_id");
    setSearchParams(next, { replace: true });
    if (entry.kind === "success") load();
  }, [searchParams, setSearchParams, load]);

  const missingScopes = useMemo(() => {
    if (!connection) return [] as string[];
    const required = ["pages_show_list", "pages_read_engagement", "pages_manage_posts", "instagram_basic", "instagram_content_publish"];
    return required.filter((s) => !connection.granted_scopes.includes(s));
  }, [connection]);

  const handleConnect = async () => {
    setConnecting(true);
    try {
      const { data, error } = await supabase.functions.invoke("meta-oauth-start", {
        body: { team_id: activeTeamId ?? null, return_path: "/settings" },
      });
      if (error || !(data as any)?.authorization_url) {
        toast.error((error as any)?.message ?? "Could not start Meta connection");
        return;
      }
      window.location.href = (data as any).authorization_url as string;
    } finally {
      setConnecting(false);
    }
  };

  const handleRefresh = async () => {
    if (!connection) return;
    setRefreshing(true);
    try {
      const { error } = await supabase.functions.invoke("meta-connection-refresh", {
        body: { connection_id: connection.id },
      });
      if (error) toast.error("Refresh failed");
      else toast.success("Meta connection refreshed");
      await load();
    } finally {
      setRefreshing(false);
    }
  };

  const handleToggleAccount = async (row: MetaAccountRow, next: boolean) => {
    if (!connection) return;
    setSavingSelection(row.id);
    const prev = accounts;
    setAccounts((cur) => cur.map((a) => (a.id === row.id ? { ...a, is_selected: next } : a)));
    const { error } = await supabase.functions.invoke("meta-select-accounts", {
      body: { connection_id: connection.id, selections: [{ account_id: row.id, is_selected: next }] },
    });
    if (error) {
      setAccounts(prev);
      toast.error("Could not update selection");
    }
    setSavingSelection(null);
  };

  const handleToggleAdminPublishing = async (next: boolean) => {
    if (!connection) return;
    setSavingAdminFlag(true);
    const { error } = await supabase.functions.invoke("meta-select-accounts", {
      body: { connection_id: connection.id, allow_team_admin_publishing: next },
    });
    if (error) toast.error("Could not update permission");
    else {
      toast.success("Updated");
      setConnection({ ...connection, allow_team_admin_publishing: next });
    }
    setSavingAdminFlag(false);
  };

  const handleDisconnect = async () => {
    if (!connection) return;
    const { error } = await supabase.functions.invoke("meta-disconnect", {
      body: { connection_id: connection.id },
    });
    if (error) {
      toast.error("Disconnect failed");
    } else {
      toast.success("Disconnected from Meta");
      await load();
    }
    setDisconnectOpen(false);
  };

  return (
    <div className="glass-panel rounded-xl p-6 space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h2 className="text-lg font-semibold text-foreground flex items-center gap-2">
            <Link2 className="h-5 w-5" /> Social connections
          </h2>
          <p className="text-xs text-muted-foreground max-w-md">
            Connect Meta to publish to your Facebook Pages and linked Instagram
            Professional accounts. Personal Facebook profiles are not supported.
          </p>
        </div>
        {!connection && (
          <Button
            onClick={handleConnect}
            disabled={connecting || !canConnect}
            className="gradient-primary text-primary-foreground gap-2"
          >
            {connecting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Facebook className="h-4 w-4" />}
            Connect Meta
          </Button>
        )}
      </div>

      {inTeamContext && !canConnect && !connection && (
        <p className="text-xs text-amber-500/90">
          Only the team owner can connect this workspace to Meta. Ask your team
          owner to set it up.
        </p>
      )}

      {loading && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" /> Loading connection status…
        </div>
      )}

      {!loading && connection && (
        <div className="space-y-5">
          <div className="rounded-lg border border-border p-4 bg-card/40 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-foreground">
                  Connected as {connection.meta_display_name ?? "Meta user"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Status: <span className="font-mono">{connection.status}</span>
                  {connection.last_validated_at && (
                    <> · Last validated {new Date(connection.last_validated_at).toLocaleString()}</>
                  )}
                  {connection.token_expires_at && (
                    <> · Token expires {new Date(connection.token_expires_at).toLocaleString()}</>
                  )}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {canManage && (
                  <Button size="sm" variant="outline" className="border-border gap-2"
                    onClick={handleRefresh} disabled={refreshing}>
                    {refreshing ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    Refresh
                  </Button>
                )}
                {canDisconnect && (
                  <Button size="sm" variant="outline" className="border-destructive/40 text-destructive gap-2"
                    onClick={() => setDisconnectOpen(true)}>
                    <Unlink className="h-4 w-4" /> Disconnect
                  </Button>
                )}
              </div>
            </div>

            {(missingScopes.length > 0 || connection.status !== "active") && (
              <div className="flex items-start gap-2 text-xs text-amber-500 pt-2 border-t border-border">
                <AlertTriangle className="h-4 w-4 mt-0.5" />
                <div>
                  {missingScopes.length > 0 ? (
                    <>Missing permissions: <span className="font-mono">{missingScopes.join(", ")}</span>. Reconnect and approve every permission to publish.</>
                  ) : (
                    <>This connection needs attention. Try Refresh or reconnect.</>
                  )}
                </div>
              </div>
            )}
          </div>

          {inTeamContext && teamOwnerId === user?.id && (
            <div className="flex items-center justify-between gap-4 rounded-lg border border-border p-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Allow team admins to schedule &amp; publish</p>
                <p className="text-xs text-muted-foreground">Team admins can then select destinations and schedule posts. Owner remains in control of connect/disconnect.</p>
              </div>
              <Switch
                checked={connection.allow_team_admin_publishing}
                disabled={savingAdminFlag}
                onCheckedChange={handleToggleAdminPublishing}
              />
            </div>
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Destinations</p>
            {accounts.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No Pages or Instagram Professional accounts were discovered. Make sure
                the connected Meta user manages at least one Page and grant access to
                it, then hit Refresh.
              </p>
            )}
            <ul className="space-y-2">
              {accounts.map((a) => {
                const Icon = a.platform === "instagram" ? Instagram : Facebook;
                const secondary = a.platform === "instagram"
                  ? (a.username ? `@${a.username}` : "Instagram Professional")
                  : "Facebook Page";
                const disabledReason = !a.can_publish
                  ? (a.status !== "active" ? "Access revoked" : "Missing content-creation permission on this Page")
                  : null;
                return (
                  <li key={a.id} className="flex items-center justify-between gap-3 rounded-lg border border-border p-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <Icon className="h-4 w-4 text-muted-foreground shrink-0" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-foreground truncate">{a.account_name}</p>
                        <p className="text-xs text-muted-foreground truncate">
                          {secondary}
                          {disabledReason && <> · <span className="text-amber-500">{disabledReason}</span></>}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {savingSelection === a.id && <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />}
                      <Switch
                        checked={a.is_selected}
                        onCheckedChange={(v) => handleToggleAccount(a, v)}
                        disabled={!canManage || !a.can_publish || savingSelection === a.id}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>
        </div>
      )}

      <div className="pt-3 border-t border-border text-xs text-muted-foreground space-x-3">
        <Link to="/privacy" className="text-primary hover:underline inline-flex items-center gap-1">Privacy <ExternalLink className="h-3 w-3" /></Link>
        <Link to="/terms" className="text-primary hover:underline inline-flex items-center gap-1">Terms <ExternalLink className="h-3 w-3" /></Link>
        <Link to="/data-deletion" className="text-primary hover:underline inline-flex items-center gap-1">Data Deletion <ExternalLink className="h-3 w-3" /></Link>
      </div>

      <AlertDialog open={disconnectOpen} onOpenChange={setDisconnectOpen}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="flex items-center gap-2">
              <AlertTriangle className="h-5 w-5 text-destructive" /> Disconnect Meta?
            </AlertDialogTitle>
            <AlertDialogDescription>
              We will delete your Meta credentials from our system and cancel any
              scheduled posts that have not been published yet. Posts that have
              already been published remain on Meta. You can reconnect later.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); handleDisconnect(); }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
