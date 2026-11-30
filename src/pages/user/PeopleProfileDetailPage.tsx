import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import { useAuth } from "@/contexts/AuthContext";
import { usePeopleConnection, usePeopleProfileDetail } from "@/hooks/usePeopleProfiles";
import {
  CONNECTION_ERROR_HINTS,
  PEOPLE_PROFILE_FILE_LABELS,
  syncPeopleCloner,
} from "@/lib/peopleProfilesApi";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { PeopleProfileStatusBadge } from "@/components/people/PeopleProfileStatusBadge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import { ArrowLeft, Loader2, Megaphone, RefreshCw } from "lucide-react";
import { toast } from "sonner";

function stamp(value: string | null | undefined) {
  return value ? new Date(value).toLocaleString() : "—";
}

/** Only http(s) and mailto links survive; everything else is dropped. */
function safeUrl(url: string) {
  try {
    const parsed = new URL(url, "https://example.invalid");
    return ["http:", "https:", "mailto:"].includes(parsed.protocol) ? url : "";
  } catch {
    return "";
  }
}

export default function PeopleProfileDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { activeTeamId, canManageActiveTeam } = useAuth();

  const connectionQuery = usePeopleConnection();
  const connectionStatus = connectionQuery.data?.connection?.status ?? null;
  const errorCode = connectionQuery.data?.connection?.last_error_code ?? null;

  const { data: profile, isLoading, isError, refetch } = usePeopleProfileDetail(
    id,
    connectionStatus,
    !!activeTeamId && !connectionQuery.isLoading,
  );

  const syncMutation = useMutation({
    mutationFn: () => syncPeopleCloner(activeTeamId!),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["people-connection", activeTeamId] });
      queryClient.invalidateQueries({ queryKey: ["people-profile", activeTeamId] });
      queryClient.invalidateQueries({ queryKey: ["people-profiles", activeTeamId] });
      toast.success("Sync complete");
    },
    onError: (err: Error) => toast.error(err.message),
  });

  if (!activeTeamId) {
    return <ErrorState title="Team workspace required" message="Switch to a team workspace to view People Profiles." />;
  }
  if (isLoading) return <LoadingState message="Loading profile..." />;
  if (isError) return <ErrorState title="Could not load this profile" onRetry={() => refetch()} />;
  if (!profile) {
    return (
      <ErrorState
        title="Profile not available"
        message="This profile does not exist in your team workspace, or you do not have access to it."
      />
    );
  }

  const hint = errorCode ? CONNECTION_ERROR_HINTS[errorCode] ?? null : null;

  return (
    <div>
      <Button variant="ghost" size="sm" className="mb-3 -ml-2" onClick={() => { navigate("/people-profiles"); }}>
        <ArrowLeft className="h-4 w-4 mr-1" /> People Profiles
      </Button>

      <PageHeader
        title={profile.display_name}
        description="This profile guides communication style. It is not a synthesized audio voice."
      >
        <div className="flex flex-wrap items-center gap-2">
          <PeopleProfileStatusBadge status={profile.status} />
          {canManageActiveTeam && (
            <Button variant="outline" onClick={() => { syncMutation.mutate(); }} disabled={syncMutation.isPending}>
              {syncMutation.isPending
                ? <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                : <RefreshCw className="h-4 w-4 mr-2" />}
              Sync latest
            </Button>
          )}
          {profile.status === "ready" && (
            <Button
              onClick={() => { navigate("/campaigns", { state: { peopleProfileId: profile.id, peopleProfileName: profile.display_name } }); }
              }
            >
              <Megaphone className="h-4 w-4 mr-2" /> Use in new campaign
            </Button>
          )}
        </div>
      </PageHeader>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 mb-6">
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Current version</p>
          <p className="text-sm font-medium mt-1">
            {profile.current_version ? `v${String(profile.current_version.version)}` : "Not imported"}
            {profile.latest_version !== null &&
              profile.current_version &&
              profile.latest_version > profile.current_version.version &&
              ` (v${String(profile.latest_version)} available)`}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Published / imported</p>
          <p className="text-sm font-medium mt-1">{stamp(profile.current_version?.published_at)}</p>
          <p className="text-xs text-muted-foreground mt-1">Imported {stamp(profile.current_version?.imported_at)}</p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Consent &amp; retention</p>
          <p className="text-sm font-medium mt-1">
            {profile.allow_output_retention ? "Output retention allowed" : "Output retention not allowed"}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Consent updated {stamp(profile.last_consent_updated_at)}
          </p>
        </Card>
        <Card className="p-4">
          <p className="text-xs text-muted-foreground">Connection health</p>
          <p className="text-sm font-medium mt-1">
            {connectionStatus === "revoked" ? "Reconnect required" : connectionStatus ?? "Not connected"}
          </p>
          {hint && <p className="text-xs text-destructive mt-1">{hint}</p>}
        </Card>
      </div>

      {profile.files.length === 0 ? (
        <Card className="p-6 text-sm text-muted-foreground">
          No imported files are available for this profile yet.
        </Card>
      ) : (
        <Accordion type="multiple" className="space-y-2">
          {profile.files.map((file) => (
            <AccordionItem key={file.filename} value={file.filename} className="border rounded-lg px-4">
              <AccordionTrigger className="text-sm font-medium">
                {PEOPLE_PROFILE_FILE_LABELS[file.filename] ?? file.filename}
              </AccordionTrigger>
              <AccordionContent>
                <div className="chat-prose max-w-none break-words">
                  {/* Raw HTML is disabled (no rehype-raw); links are scheme-checked. */}
                  <ReactMarkdown urlTransform={safeUrl}>{file.content}</ReactMarkdown>
                </div>
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}

      <p className="text-xs text-muted-foreground mt-6">
        Imported profile content is read-only. Corrections are made in People Cloner and arrive with the next sync.
      </p>
    </div>
  );
}
