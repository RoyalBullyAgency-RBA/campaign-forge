import { useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { AvatarFormData } from "@/lib/schemas/avatar";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { AvatarForm } from "@/components/avatars/AvatarForm";
import { AiFormGuide } from "@/components/shared/AiFormGuide";
import { EntityFileExplorer } from "@/components/files/EntityFileExplorer";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ArrowLeft, Megaphone, UserCircle, FolderOpen } from "lucide-react";
import { formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";

export default function AvatarDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [filesOpen, setFilesOpen] = useState(false);
  const [pendingSuggestions, setPendingSuggestions] = useState<{ id: number; items: Array<{ field: string; value: unknown }> } | null>(null);

  const { data: avatar, isLoading, isError, refetch } = useQuery({
    queryKey: ["avatar", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avatars")
        .select("*")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!id && !!user?.id,
  });

  const { data: campaigns = [] } = useQuery({
    queryKey: ["avatar-campaigns", id],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaigns")
        .select("id, name, status, created_at")
        .eq("avatar_id", id!)
        .order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: async (data: AvatarFormData) => {
      const { error } = await supabase
        .from("avatars")
        .update({
          name: data.name,
          industry: data.industry || null,
          audience_type: data.audience_type || null,
          demographics: data.demographics as unknown as Json,
          psychographics: data.psychographics as unknown as Json,
          pain_points: data.pain_points as unknown as Json,
          desires: data.desires as unknown as Json,
          objections: data.objections as unknown as Json,
          buying_triggers: data.buying_triggers as unknown as Json,
          tone_preferences: data.tone_preferences as unknown as Json,
          notes: data.notes || null,
        })
        .eq("id", id!);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Avatar updated");
      setShowEdit(false);
      queryClient.invalidateQueries({ queryKey: ["avatar", id] });
      queryClient.invalidateQueries({ queryKey: ["avatars"] });
      logActivity({ actorUserId: user!.id, entityType: "avatar", entityId: id!, action: "updated" });
    },
    onError: (err: any) => toast.error(err.message),
  });

  if (isLoading) return <LoadingState message="Loading avatar..." />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!avatar) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <UserCircle className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-bold text-foreground">Avatar not found</h2>
        <Button variant="outline" onClick={() => navigate("/avatars")} className="border-border gap-2">
          <ArrowLeft className="h-4 w-4" /> Back to Avatars
        </Button>
      </div>
    );
  }

  const painPoints = (avatar.pain_points as string[]) ?? [];
  const desires = (avatar.desires as string[]) ?? [];
  const objections = (avatar.objections as string[]) ?? [];
  const buyingTriggers = (avatar.buying_triggers as string[]) ?? [];
  const demographics = (avatar.demographics as Record<string, string>) ?? {};
  const psychographics = (avatar.psychographics as Record<string, string>) ?? {};
  const tonePreferences = (avatar.tone_preferences as Record<string, string>) ?? {};
  const canEdit = avatar.user_id === user?.id;

  const tagColorMap: Record<string, string> = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/10 text-warning",
    info: "bg-info/10 text-info",
  };

  const TagList = ({ items, color = "primary" }: { items: string[]; color?: string }) => (
    <div className="flex flex-wrap gap-1.5">
      {items.length === 0 ? (
        <span className="text-xs text-muted-foreground italic">None added</span>
      ) : (
        items.map((item, i) => (
          <span key={i} className={`inline-block text-xs rounded-md px-2 py-0.5 ${tagColorMap[color] ?? tagColorMap.primary}`}>
            {item}
          </span>
        ))
      )}
    </div>
  );

  const KVList = ({ data }: { data: Record<string, string> }) => {
    const entries = Object.entries(data);
    if (entries.length === 0) return <span className="text-xs text-muted-foreground italic">None added</span>;
    return (
      <div className="space-y-1.5">
        {entries.map(([k, v]) => (
          <div key={k} className="flex items-baseline gap-2">
            <span className="text-xs font-medium text-primary shrink-0">{k}</span>
            <span className="text-xs text-muted-foreground">→</span>
            <span className="text-xs text-foreground">{v}</span>
          </div>
        ))}
      </div>
    );
  };

  return (
    <div>
      <div className="mb-4">
        <Button variant="ghost" onClick={() => navigate("/avatars")} className="text-muted-foreground gap-1.5 -ml-2">
          <ArrowLeft className="h-4 w-4" /> Avatars
        </Button>
      </div>

      <PageHeader title={avatar.name} description={[avatar.industry, avatar.audience_type].filter(Boolean).join(" · ") || "Customer persona"}>
        {canEdit && (
          <Button variant="outline" onClick={() => setShowEdit(true)} className="border-border">
            Edit
          </Button>
        )}
      </PageHeader>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main content */}
        <div className="lg:col-span-2 space-y-5">
          <Section title="Demographics"><KVList data={demographics} /></Section>
          <Section title="Psychographics"><KVList data={psychographics} /></Section>
          <Section title="Pain Points"><TagList items={painPoints} /></Section>
          <Section title="Desires"><TagList items={desires} color="success" /></Section>
          <Section title="Objections"><TagList items={objections} color="warning" /></Section>
          <Section title="Buying Triggers"><TagList items={buyingTriggers} color="info" /></Section>
          <Section title="Tone Preferences"><KVList data={tonePreferences} /></Section>
          {avatar.notes && (
            <Section title="Notes">
              <p className="text-sm text-foreground whitespace-pre-wrap">{avatar.notes}</p>
            </Section>
          )}
          <AvatarFilesCard
            avatarId={avatar.id}
            ownerId={avatar.user_id}
            currentUserId={user?.id ?? null}
            onOpen={() => setFilesOpen(true)}
          />
          <EntityFileExplorer
            entityType="avatar"
            entityId={avatar.id}
            ownerId={avatar.user_id}
            currentUserId={user?.id ?? null}
            open={filesOpen}
            onOpenChange={setFilesOpen}
          />
        </div>

        {/* Sidebar */}
        <div className="space-y-5">
          <div className="glass-panel rounded-xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Megaphone className="h-4 w-4 text-primary" /> Related Campaigns
            </h3>
            {campaigns.length === 0 ? (
              <p className="text-xs text-muted-foreground italic">No campaigns use this avatar yet</p>
            ) : (
              <div className="space-y-2">
                {campaigns.map((c: any) => (
                  <button
                    key={c.id}
                    onClick={() => navigate(`/campaigns/${c.id}`)}
                    className="w-full flex items-center justify-between rounded-lg border border-border p-2.5 text-left hover:bg-muted/50 transition-colors"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-medium text-foreground truncate">{c.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        {formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}
                      </p>
                    </div>
                    <StatusBadge status={c.status} />
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="glass-panel rounded-xl p-5 space-y-2">
            <h3 className="text-sm font-semibold text-foreground">Info</h3>
            <div className="text-xs text-muted-foreground space-y-1">
              <p>Created {formatDistanceToNow(new Date(avatar.created_at), { addSuffix: true })}</p>
              <p>Updated {formatDistanceToNow(new Date(avatar.updated_at), { addSuffix: true })}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Inline Edit Dialog */}
      <Dialog open={showEdit} onOpenChange={(open) => { setShowEdit(open); if (!open) setPendingSuggestions(null); }}>
        <DialogContent className="bg-background border-border max-w-6xl w-[95vw] max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-foreground">Edit Avatar</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-0 flex-1 min-h-0 overflow-hidden">
            <div className="overflow-y-auto px-6 py-4 min-h-0">
              <AvatarForm
                initialData={{
                  name: avatar.name,
                  industry: avatar.industry ?? "",
                  audience_type: avatar.audience_type ?? "",
                  demographics,
                  psychographics,
                  pain_points: painPoints,
                  desires,
                  objections,
                  buying_triggers: buyingTriggers,
                  tone_preferences: tonePreferences,
                  notes: avatar.notes ?? "",
                }}
                onSubmit={async (data) => { await updateMutation.mutateAsync(data); }}
                onCancel={() => setShowEdit(false)}
                isSubmitting={updateMutation.isPending}
                submitLabel="Save Changes"
                pendingSuggestions={pendingSuggestions}
              />
            </div>
            <div className="border-l border-border bg-card/20 p-3 min-h-0 hidden md:flex md:flex-col overflow-hidden">
              <AiFormGuide
                formType="avatar"
                onApplySuggestions={(items) => setPendingSuggestions({ id: Date.now(), items })}
                currentValues={{
                  name: avatar.name,
                  industry: avatar.industry ?? "",
                  audience_type: avatar.audience_type ?? "",
                  demographics,
                  psychographics,
                  pain_points: painPoints,
                  desires,
                  objections,
                  buying_triggers: buyingTriggers,
                  tone_preferences: tonePreferences,
                  notes: avatar.notes ?? "",
                }}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="glass-panel rounded-xl p-5 space-y-3">
      <h3 className="text-sm font-semibold text-foreground">{title}</h3>
      {children}
    </div>
  );
}

function AvatarFilesCard({
  avatarId,
  ownerId,
  currentUserId,
  onOpen,
}: {
  avatarId: string;
  ownerId: string;
  currentUserId: string | null;
  onOpen: () => void;
}) {
  const { data: counts } = useQuery({
    queryKey: ["avatar-files-summary", avatarId],
    queryFn: async () => {
      const [filesRes, foldersRes] = await Promise.all([
        supabase.from("avatar_files").select("id", { count: "exact", head: true }).eq("avatar_id", avatarId),
        (supabase as any).from("avatar_folders").select("id", { count: "exact", head: true }).eq("avatar_id", avatarId),
      ]);
      return {
        files: filesRes.count ?? 0,
        folders: foldersRes.count ?? 0,
      };
    },
    enabled: !!avatarId,
  });

  const { canManageActiveTeam } = useAuth();
  const isOwner = (!!currentUserId && currentUserId === ownerId) || canManageActiveTeam;
  const fileCount = counts?.files ?? 0;
  const folderCount = counts?.folders ?? 0;

  return (
    <div className="glass-panel rounded-xl p-5 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <h3 className="text-sm font-semibold text-foreground">Context Files</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          {fileCount} {fileCount === 1 ? "file" : "files"} · {folderCount}{" "}
          {folderCount === 1 ? "folder" : "folders"}. Used as context when generating campaigns.
        </p>
      </div>
      <Button
        size="sm"
        onClick={onOpen}
        className="gradient-primary text-primary-foreground gap-1.5 shrink-0"
      >
        <FolderOpen className="h-3.5 w-3.5" />
        {isOwner ? "Open Avatar Files" : "View Files"}
      </Button>
    </div>
  );
}
