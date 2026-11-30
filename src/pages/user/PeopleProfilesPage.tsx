import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { usePeopleConnection, usePeopleProfilesList } from "@/hooks/usePeopleProfiles";
import {
  CONNECTION_ERROR_HINTS,
  connectPeopleCloner,
  disconnectPeopleCloner,
  syncPeopleCloner,
} from "@/lib/peopleProfilesApi";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { EmptyState } from "@/components/shared/EmptyState";
import { PeopleConnectionDialog } from "@/components/people/PeopleConnectionDialog";
import { PeopleProfileStatusBadge } from "@/components/people/PeopleProfileStatusBadge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Contact, Loader2, Plug, RefreshCw, Search, Unplug, KeyRound } from "lucide-react";
import { toast } from "sonner";

function timeAgo(value: string | null) {
  if (!value) return "never";
  return new Date(value).toLocaleString();
}

export default function PeopleProfilesPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeTeamId, canManageActiveTeam } = useAuth();

  const [search, setSearch] = useState("");
  const [dialogMode, setDialogMode] = useState<"connect" | "rotate" | null>(null);
  const [dialogError, setDialogError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const connectionQuery = usePeopleConnection();
  const connection = connectionQuery.data?.connection ?? null;
  const connectionStatus = connection?.status ?? null;
  const isConnected = !!connection && connectionStatus !== "disconnected";

  const profilesQuery = usePeopleProfilesList(connectionStatus, !!activeTeamId && !connectionQuery.isLoading);

  const invalidate = () => {
    queryClient.invalidateQueries({ queryKey: ["people-connection", activeTeamId] });
    queryClient.invalidateQueries({ queryKey: ["people-profiles", activeTeamId] });
  };

  const connectMutation = useMutation({
    mutationFn: ({ credential, rotate }: { credential: string; rotate: boolean }) =>
      connectPeopleCloner(activeTeamId!, credential, rotate),
    onSuccess: () => {
      setDialogMode(null);
      setDialogError(null);
      invalidate();
      toast.success("People Cloner connected and synchronized");
    },
    onError: (err: Error) => { setDialogError(err.message); },
  });

  const syncMutation = useMutation({
    mutationFn: () => syncPeopleCloner(activeTeamId!),
    onSuccess: () => { invalidate(); toast.success("Sync complete"); },
    onError: (err: Error) => toast.error(err.message),
  });

  const disconnectMutation = useMutation({
    mutationFn: () => disconnectPeopleCloner(activeTeamId!),
    onSuccess: (res) => {
      setConfirmDisconnect(false);
      invalidate();
      toast.success(res.notice ?? "People Cloner disconnected");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const profiles = profilesQuery.data ?? [];
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return profiles;
    return profiles.filter((p) => p.display_name.toLowerCase().includes(q));
  }, [profiles, search]);

  if (!activeTeamId) {
    return (
      <div>
        <PageHeader title="People Profiles" description="Imported communication profiles from People Cloner." />
        <EmptyState
          icon={Contact}
          title="A team workspace is required"
          description="People Profiles belong to a team. Switch to a team in the workspace switcher, or create one, then connect People Cloner."
          actionLabel="Go to Team"
          onAction={() => { navigate("/team"); }}
        />
      </div>
    );
  }

  const errorHint = connection?.last_error_code
    ? CONNECTION_ERROR_HINTS[connection.last_error_code] ??
      "The last attempt did not finish. Try syncing again."
    : null;

  return (
    <div>
      <PageHeader
        title="People Profiles"
        description="Imported from People Cloner. These profiles guide communication style — they are not synthesized audio voices."
      >
        {canManageActiveTeam && (
          <div className="flex flex-wrap items-center gap-2">
            {isConnected ? (
              <>
                <Button
                  variant="outline"
                  onClick={() => { syncMutation.mutate(); }}
                  disabled={syncMutation.isPending}
                >
                  {syncMutation.isPending
                    ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    : <RefreshCw className="h-4 w-4 mr-2" />}
                  Sync now
                </Button>
                <Button variant="outline" onClick={() => { setDialogError(null); setDialogMode("rotate"); }}>
                  <KeyRound className="h-4 w-4 mr-2" /> Rotate token
                </Button>
                <Button variant="outline" onClick={() => { setConfirmDisconnect(true); }}>
                  <Unplug className="h-4 w-4 mr-2" /> Disconnect
                </Button>
              </>
            ) : (
              <Button onClick={() => { setDialogError(null); setDialogMode("connect"); }}>
                <Plug className="h-4 w-4 mr-2" /> Connect People Cloner
              </Button>
            )}
          </div>
        )}
      </PageHeader>

      {connectionQuery.isError && (
        <ErrorState
          title="Could not load the connection"
          message="The People Cloner connection status is unavailable right now."
          onRetry={() => connectionQuery.refetch()}
        />
      )}

      {isConnected && (
        <Card className="p-4 mb-6 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
          <span className="flex items-center gap-2">
            <span className="text-muted-foreground">Connection</span>
            <Badge variant={connectionStatus === "connected" ? "secondary" : "destructive"} className="rounded-full">
              {connectionStatus === "revoked" ? "Reconnect required" : connectionStatus}
            </Badge>
          </span>
          {connection?.token_prefix && (
            <span className="text-muted-foreground">Token {connection.token_prefix}…</span>
          )}
          <span className="text-muted-foreground">Last sync: {timeAgo(connection?.last_synced_at ?? null)}</span>
          {errorHint && <span className="text-destructive w-full">{errorHint}</span>}
        </Card>
      )}

      {isConnected && profiles.length > 0 && (
        <div className="relative mb-4 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            className="pl-9"
            placeholder="Search profiles"
            aria-label="Search People Profiles"
            value={search}
            onChange={(e) => { setSearch(e.target.value); }}
          />
        </div>
      )}

      {profilesQuery.isLoading || connectionQuery.isLoading ? (
        <LoadingState message="Loading profiles..." />
      ) : profilesQuery.isError ? (
        <ErrorState
          title="Could not load profiles"
          message="Please try again."
          onRetry={() => profilesQuery.refetch()}
        />
      ) : profiles.length === 0 ? (
        <EmptyState
          icon={Contact}
          title={isConnected ? "No profiles yet" : "People Cloner is not connected"}
          description={
            "Three steps: 1) create an integration token in People Cloner, 2) each participant grants consent and publishes their profile, 3) run a sync here to import them."
          }
          actionLabel={canManageActiveTeam && !isConnected ? "Connect People Cloner" : undefined}
          onAction={canManageActiveTeam && !isConnected ? () => { setDialogMode("connect"); } : undefined}
        />
      ) : filtered.length === 0 ? (
        <p className="text-sm text-muted-foreground py-10 text-center">No profiles match that search.</p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {filtered.map((p) => (
            <Card
              key={p.id}
              role="button"
              tabIndex={0}
              onClick={() => { navigate(`/people-profiles/${p.id}`); }}
              onKeyDown={(e) => { if (e.key === "Enter") navigate(`/people-profiles/${p.id}`); }}
              className="p-4 cursor-pointer hover:border-primary/40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="font-semibold text-foreground truncate">{p.display_name}</h3>
                <PeopleProfileStatusBadge status={p.status} />
              </div>
              <dl className="mt-3 space-y-1 text-xs text-muted-foreground">
                <div className="flex justify-between gap-2">
                  <dt>Imported version</dt>
                  <dd>{p.current_version !== null ? `v${String(p.current_version)}` : "—"}</dd>
                </div>
                <div className="flex justify-between gap-2">
                  <dt>Last synchronized</dt>
                  <dd>{timeAgo(p.last_seen_at)}</dd>
                </div>
              </dl>
            </Card>
          ))}
        </div>
      )}

      <PeopleConnectionDialog
        open={dialogMode !== null}
        mode={dialogMode ?? "connect"}
        submitting={connectMutation.isPending}
        error={dialogError}
        onOpenChange={(open) => { if (!open) { setDialogMode(null); setDialogError(null); } }}
        onSubmit={async (credential) => {
          await connectMutation.mutateAsync({ credential, rotate: dialogMode === "rotate" }).catch(() => undefined);
        }}
      />

      <AlertDialog open={confirmDisconnect} onOpenChange={setConfirmDisconnect}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Disconnect People Cloner?</AlertDialogTitle>
            <AlertDialogDescription>
              The stored token and every imported profile file are deleted here, and profiles pinned
              to campaigns become unavailable. This does not revoke the token in People Cloner —
              revoke it there as well, under Integrations.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={disconnectMutation.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => { e.preventDefault(); disconnectMutation.mutate(); }}
              disabled={disconnectMutation.isPending}
            >
              Disconnect
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
