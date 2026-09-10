import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { AvatarFormData } from "@/lib/schemas/avatar";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { AvatarCard } from "@/components/avatars/AvatarCard";
import { AvatarForm } from "@/components/avatars/AvatarForm";
import { AiFormGuide } from "@/components/shared/AiFormGuide";
import { ShareAssetModal } from "@/components/team/ShareAssetModal";
import { SubmissionErrorDialog, SubmissionError } from "@/components/shared/SubmissionErrorDialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Accordion, AccordionContent, AccordionItem, AccordionTrigger,
} from "@/components/ui/accordion";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Plus, Search, UserCircle, Share2 } from "lucide-react";
import { toast } from "sonner";
import type { Json } from "@/integrations/supabase/types";

type SortOption = "newest" | "oldest" | "name";

export default function AvatarsPage() {
  const { user, activeTeamId, isActiveTeamOwner } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");
  const [showCreate, setShowCreate] = useState(false);
  const [pendingSuggestions, setPendingSuggestions] = useState<{ id: number; items: Array<{ field: string; value: unknown }> } | null>(null);
  const [editingAvatar, setEditingAvatar] = useState<any | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [affectedCampaignCount, setAffectedCampaignCount] = useState(0);
  const [memberFilter, setMemberFilter] = useState<string>("all"); // "all" | "mine" | userId
  const [shareTarget, setShareTarget] = useState<{ id: string; name: string } | null>(null);
  const [submissionError, setSubmissionError] = useState<SubmissionError | null>(null);

  const formatValidationErrors = (errors: Record<string, { message?: string }>) => {
    const lines = Object.entries(errors)
      .map(([field, e]) => `• ${field}: ${e?.message ?? "Invalid value"}`)
      .filter(Boolean);
    return lines.length
      ? `Please fix the following fields before saving:\n\n${lines.join("\n")}`
      : "Some fields are invalid. Please review the form and try again.";
  };

  async function openDeleteDialog(avatarId: string) {
    try {
      const { count } = await supabase
        .from("campaigns")
        .select("*", { count: "exact", head: true })
        .eq("avatar_id", avatarId)
        .eq("user_id", user!.id);
      setAffectedCampaignCount(count ?? 0);
      setDeletingId(avatarId);
    } catch (err: any) {
      toast.error("Could not check linked campaigns: " + err.message);
    }
  }

  // ===== MODE DETECTION =====
  const mode: "personal" | "owner" | "member" =
    !activeTeamId ? "personal" : isActiveTeamOwner ? "owner" : "member";

  // ===== TEAM MEMBER PROFILES (owner mode) =====
  const { data: teamMemberProfiles = [] } = useQuery({
    queryKey: ["team-member-profiles", activeTeamId],
    enabled: mode === "owner" && !!activeTeamId,
    queryFn: async () => {
      const { data: ids, error } = await supabase.rpc("get_team_member_ids", {
        p_team_id: activeTeamId!,
      });
      if (error) throw error;
      const memberIds = (ids ?? []).map((r: any) => r.user_id).filter((id: string) => id !== user!.id);
      if (memberIds.length === 0) return [];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url, email")
        .in("id", memberIds);
      return profiles ?? [];
    },
  });

  // ===== MAIN AVATARS QUERY =====
  const { data: avatars = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["avatars", mode, activeTeamId, user?.id],
    queryFn: async () => {
      if (mode === "personal") {
        const { data, error } = await supabase
          .from("avatars")
          .select("*")
          .eq("user_id", user!.id)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return data ?? [];
      }
      if (mode === "owner") {
        const { data: ids, error: idsErr } = await supabase.rpc("get_team_member_ids", {
          p_team_id: activeTeamId!,
        });
        if (idsErr) throw idsErr;
        const memberIds = (ids ?? []).map((r: any) => r.user_id);
        const allIds = Array.from(new Set([user!.id, ...memberIds]));
        const { data, error } = await supabase
          .from("avatars")
          .select("*")
          .in("user_id", allIds)
          .order("created_at", { ascending: false });
        if (error) throw error;
        return data ?? [];
      }
      // member
      const { data, error } = await supabase
        .from("avatars")
        .select("*")
        .eq("user_id", user!.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!user?.id,
  });

  // ===== SHARED AVATARS (member mode) =====
  const { data: sharedAvatars = [] } = useQuery({
    queryKey: ["avatars-shared", user?.id],
    enabled: mode === "member" && !!user?.id,
    queryFn: async () => {
      const { data: shares } = await supabase
        .from("asset_shares")
        .select("resource_id, shared_by")
        .eq("shared_with", user!.id)
        .eq("resource_type", "avatar");
      const ids = (shares ?? []).map((s: any) => s.resource_id);
      if (ids.length === 0) return [];
      const sharerMap = new Map((shares ?? []).map((s: any) => [s.resource_id, s.shared_by]));
      const { data: avs } = await supabase.from("avatars").select("*").in("id", ids);
      const sharerIds = Array.from(new Set([...sharerMap.values()] as string[]));
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .in("id", sharerIds);
      const profMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
      return (avs ?? []).map((a: any) => ({
        ...a,
        _ownerInfo: profMap.get(sharerMap.get(a.id) as string) ?? null,
      }));
    },
  });

  // Campaign counts (cross-user-safe via RLS)
  const { data: campaignCounts = {} } = useQuery({
    queryKey: ["avatar-campaign-counts", mode, activeTeamId, user?.id],
    queryFn: async () => {
      const avatarIds = avatars.map((a: any) => a.id);
      if (avatarIds.length === 0) return {};
      const { data } = await supabase.from("campaigns").select("avatar_id").in("avatar_id", avatarIds);
      const counts: Record<string, number> = {};
      data?.forEach((c: any) => { counts[c.avatar_id] = (counts[c.avatar_id] || 0) + 1; });
      return counts;
    },
    enabled: avatars.length > 0,
  });

  // ===== MUTATIONS =====
  const createMutation = useMutation({
    mutationFn: async (data: AvatarFormData) => {
      const { data: created, error } = await supabase.from("avatars").insert([{
        user_id: user!.id,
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
      }]).select().single();
      if (error) throw error;
      return created;
    },
    onSuccess: (created) => {
      toast.success("Avatar created");
      setShowCreate(false);
      queryClient.invalidateQueries({ queryKey: ["avatars"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-avatar-count"] });
      logActivity({ actorUserId: user!.id, entityType: "avatar", entityId: created.id, action: "created" });
    },
    onError: (err: any) => setSubmissionError({
      context: "Create Avatar",
      message: err?.message || "An unknown error occurred while creating the avatar.",
      details: err?.details || err?.hint || err?.code,
    }),
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: AvatarFormData }) => {
      const { error } = await supabase.from("avatars").update({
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
      }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Avatar updated");
      setEditingAvatar(null);
      queryClient.invalidateQueries({ queryKey: ["avatars"] });
      logActivity({ actorUserId: user!.id, entityType: "avatar", entityId: editingAvatar?.id, action: "updated" });
    },
    onError: (err: any) => setSubmissionError({
      context: "Update Avatar",
      message: err?.message || "An unknown error occurred while saving changes.",
      details: err?.details || err?.hint || err?.code,
    }),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.functions.invoke("delete-avatar", {
        body: { avatar_id: id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
    },
    onSuccess: () => {
      toast.success("Avatar deleted");
      setDeletingId(null);
      queryClient.invalidateQueries({ queryKey: ["avatars"] });
      queryClient.invalidateQueries({ queryKey: ["avatar-files"] });
      queryClient.invalidateQueries({ queryKey: ["dashboard-avatar-count"] });
      logActivity({ actorUserId: user!.id, entityType: "avatar", entityId: deletingId!, action: "deleted" });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const duplicateMutation = useMutation({
    mutationFn: async (source: any) => {
      const { error } = await supabase.from("avatars").insert([{
        user_id: user!.id,
        name: `${source.name} (Copy)`,
        industry: source.industry,
        audience_type: source.audience_type,
        demographics: source.demographics,
        psychographics: source.psychographics,
        pain_points: source.pain_points,
        desires: source.desires,
        objections: source.objections,
        buying_triggers: source.buying_triggers,
        tone_preferences: source.tone_preferences,
        notes: source.notes,
      }]);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Avatar duplicated");
      queryClient.invalidateQueries({ queryKey: ["avatars"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // ===== FILTER / SORT =====
  const filtered = useMemo(() => {
    let list = avatars as any[];
    if (mode === "owner") {
      if (memberFilter === "mine") list = list.filter((a) => a.user_id === user!.id);
      else if (memberFilter !== "all") list = list.filter((a) => a.user_id === memberFilter);
    }
    return list
      .filter((a) => {
        if (!search) return true;
        const q = search.toLowerCase();
        return (
          a.name.toLowerCase().includes(q) ||
          (a.industry ?? "").toLowerCase().includes(q) ||
          (a.audience_type ?? "").toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name);
        if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [avatars, mode, memberFilter, user, search, sort]);

  if (isLoading) return <LoadingState message="Loading avatars..." />;
  if (isError) return <ErrorState onRetry={refetch} />;

  // ===== OWNER: GROUPED VIEW =====
  const memberProfilesById = new Map(teamMemberProfiles.map((p: any) => [p.id, p]));
  const ownAvatars = filtered.filter((a) => a.user_id === user!.id);
  const memberAvatarsByMember = new Map<string, any[]>();
  for (const a of filtered) {
    if (a.user_id === user!.id) continue;
    const arr = memberAvatarsByMember.get(a.user_id) ?? [];
    arr.push(a);
    memberAvatarsByMember.set(a.user_id, arr);
  }

  const renderCard = (avatar: any, opts: { readOnly?: boolean; ownerInfo?: any } = {}) => (
    <AvatarCard
      key={avatar.id}
      avatar={avatar as any}
      campaignCount={campaignCounts[avatar.id] ?? 0}
      onClick={() => navigate(`/avatars/${avatar.id}`)}
      onEdit={opts.readOnly ? undefined : () => setEditingAvatar(avatar)}
      onDuplicate={opts.readOnly ? undefined : () => duplicateMutation.mutate(avatar)}
      onDelete={opts.readOnly ? undefined : () => openDeleteDialog(avatar.id)}
      onShare={
        !opts.readOnly && activeTeamId && isActiveTeamOwner
          ? () => setShareTarget({ id: avatar.id, name: avatar.name })
          : undefined
      }
      readOnly={opts.readOnly}
      ownerInfo={opts.ownerInfo}
    />
  );

  return (
    <div>
      <PageHeader title="Avatars" description="Manage your customer personas and ICPs">
        <Button onClick={() => setShowCreate(true)} className="gradient-primary text-primary-foreground gap-2">
          <Plus className="h-4 w-4" /> New Avatar
        </Button>
      </PageHeader>

      {/* Owner: tab/filter bar */}
      {mode === "owner" && (avatars.length > 0 || teamMemberProfiles.length > 0) && (
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          {teamMemberProfiles.length <= 3 ? (
            <Tabs value={memberFilter} onValueChange={setMemberFilter} className="w-full">
              <TabsList className="bg-muted">
                <TabsTrigger value="all">All Members</TabsTrigger>
                <TabsTrigger value="mine">Mine</TabsTrigger>
                {teamMemberProfiles.map((m: any) => (
                  <TabsTrigger key={m.id} value={m.id} className="hidden sm:flex">
                    {m.full_name?.split(" ")[0] ?? m.email?.split("@")[0]}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          ) : (
            <div className="flex gap-2 items-center flex-wrap">
              <Tabs value={memberFilter === "mine" ? "mine" : memberFilter === "all" ? "all" : "member"} onValueChange={(v) => { if (v === "all" || v === "mine") setMemberFilter(v); }} >
                <TabsList className="bg-muted">
                  <TabsTrigger value="all">All Members</TabsTrigger>
                  <TabsTrigger value="mine">Mine</TabsTrigger>
                </TabsList>
              </Tabs>
              <Select
                value={teamMemberProfiles.find((m: any) => m.id === memberFilter) ? memberFilter : ""}
                onValueChange={(v) => setMemberFilter(v)}
              >
                <SelectTrigger className="w-[200px] bg-card border-border">
                  <SelectValue placeholder="Filter by member..." />
                </SelectTrigger>
                <SelectContent className="bg-card border-border">
                  {teamMemberProfiles.map((m: any) => (
                    <SelectItem key={m.id} value={m.id}>{m.full_name ?? m.email}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
      )}

      {(avatars.length > 0 || sharedAvatars.length > 0) && (
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search avatars..." className="pl-10 bg-card border-border" />
          </div>
          <Select value={sort} onValueChange={(v) => setSort(v as SortOption)}>
            <SelectTrigger className="w-full sm:w-[160px] bg-card border-border"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="newest">Newest first</SelectItem>
              <SelectItem value="oldest">Oldest first</SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {filtered.length === 0 && avatars.length === 0 && sharedAvatars.length === 0 ? (
        <EmptyState
          icon={UserCircle}
          title="No avatars yet"
          description="Create your first customer persona to start building targeted campaigns."
          actionLabel="Create Avatar"
          onAction={() => setShowCreate(true)}
        />
      ) : filtered.length === 0 && (mode !== "member" || sharedAvatars.length === 0) ? (
        <EmptyState icon={Search} title="No results" description="Try a different search term." />
      ) : mode === "owner" && memberFilter === "all" ? (
        <div className="space-y-8">
          {ownAvatars.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-foreground mb-3">Your Avatars</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ownAvatars.map((a) => renderCard(a))}
              </div>
            </div>
          )}
          {[...memberAvatarsByMember.entries()].map(([memberId, list]) => {
            const profile = memberProfilesById.get(memberId);
            return (
              <div key={memberId}>
                <h2 className="text-sm font-semibold text-foreground mb-3 flex items-center gap-2">
                  Member: <span className="text-muted-foreground">{(profile as any)?.full_name ?? (profile as any)?.email ?? "Unknown"}</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {list.map((a) => renderCard(a, { readOnly: true, ownerInfo: profile }))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((a) => {
            const isOwn = a.user_id === user!.id;
            const profile = isOwn ? null : memberProfilesById.get(a.user_id);
            return renderCard(a, { readOnly: !isOwn, ownerInfo: profile });
          })}
        </div>
      )}

      {/* Member: Shared With Me accordion */}
      {mode === "member" && sharedAvatars.length > 0 && (
        <div className="mt-8">
          <Accordion type="single" collapsible defaultValue="shared">
            <AccordionItem value="shared" className="border-border">
              <AccordionTrigger className="text-sm font-semibold text-foreground hover:no-underline">
                <span className="flex items-center gap-2">
                  <Share2 className="h-4 w-4" /> Shared With Me ({sharedAvatars.length})
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                  {sharedAvatars.map((a: any) =>
                    renderCard(a, { readOnly: true, ownerInfo: a._ownerInfo })
                  )}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      {/* Create Dialog */}
      <Dialog open={showCreate} onOpenChange={(open) => { setShowCreate(open); if (!open) setPendingSuggestions(null); }}>
        <DialogContent className="bg-background border-border max-w-6xl w-[95vw] max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-foreground">Create Avatar</DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-0 flex-1 min-h-0 overflow-hidden">
            <div className="overflow-y-auto px-6 py-4 min-h-0">
              <AvatarForm
                onSubmit={async (data) => { await createMutation.mutateAsync(data); }}
                onCancel={() => setShowCreate(false)}
                isSubmitting={createMutation.isPending}
                submitLabel="Create Avatar"
                pendingSuggestions={pendingSuggestions}
                onInvalid={(errors) => setSubmissionError({
                  context: "Create Avatar",
                  message: formatValidationErrors(errors),
                })}
              />
            </div>
            <div className="border-l border-border bg-card/20 p-3 min-h-0 hidden md:flex md:flex-col overflow-hidden">
              <AiFormGuide
                formType="avatar"
                onApplySuggestions={(items) => setPendingSuggestions({ id: Date.now(), items })}
              />
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit Dialog */}
      <Dialog open={!!editingAvatar} onOpenChange={(open) => { if (!open) { setEditingAvatar(null); setPendingSuggestions(null); } }}>
        <DialogContent className="bg-background border-border max-w-6xl w-[95vw] max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-foreground">Edit Avatar</DialogTitle>
          </DialogHeader>
          {editingAvatar && (
            <div className="grid grid-cols-1 md:grid-cols-[1fr_400px] gap-0 flex-1 min-h-0 overflow-hidden">
              <div className="overflow-y-auto px-6 py-4 min-h-0">
                <AvatarForm
                  initialData={{
                    name: editingAvatar.name,
                    industry: editingAvatar.industry ?? "",
                    audience_type: editingAvatar.audience_type ?? "",
                    demographics: (editingAvatar.demographics as Record<string, string>) ?? {},
                    psychographics: (editingAvatar.psychographics as Record<string, string>) ?? {},
                    pain_points: (editingAvatar.pain_points as string[]) ?? [],
                    desires: (editingAvatar.desires as string[]) ?? [],
                    objections: (editingAvatar.objections as string[]) ?? [],
                    buying_triggers: (editingAvatar.buying_triggers as string[]) ?? [],
                    tone_preferences: (editingAvatar.tone_preferences as Record<string, string>) ?? {},
                    notes: editingAvatar.notes ?? "",
                  }}
                  onSubmit={async (data) => { await updateMutation.mutateAsync({ id: editingAvatar.id, data }); }}
                  onCancel={() => setEditingAvatar(null)}
                  isSubmitting={updateMutation.isPending}
                  submitLabel="Save Changes"
                  pendingSuggestions={pendingSuggestions}
                  onInvalid={(errors) => setSubmissionError({
                    context: "Update Avatar",
                    message: formatValidationErrors(errors),
                  })}
                />
              </div>
              <div className="border-l border-border bg-card/20 p-3 min-h-0 hidden md:flex md:flex-col overflow-hidden">
                <AiFormGuide
                  formType="avatar"
                  onApplySuggestions={(items) => setPendingSuggestions({ id: Date.now(), items })}
                  currentValues={{
                    name: editingAvatar.name,
                    industry: editingAvatar.industry ?? "",
                    audience_type: editingAvatar.audience_type ?? "",
                    demographics: editingAvatar.demographics ?? {},
                    psychographics: editingAvatar.psychographics ?? {},
                    pain_points: editingAvatar.pain_points ?? [],
                    desires: editingAvatar.desires ?? [],
                    objections: editingAvatar.objections ?? [],
                    buying_triggers: editingAvatar.buying_triggers ?? [],
                    tone_preferences: editingAvatar.tone_preferences ?? {},
                    notes: editingAvatar.notes ?? "",
                  }}
                />
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <AlertDialog open={!!deletingId} onOpenChange={(open) => !open && setDeletingId(null)}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete Avatar</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              {affectedCampaignCount === 0
                ? "This avatar is not used by any campaigns. Deleting it is safe."
                : `⚠️ Warning: ${affectedCampaignCount} campaign(s) use this avatar. Deleting this avatar will permanently remove it and may break those campaigns. This cannot be undone.`}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deletingId && deleteMutation.mutate(deletingId)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {affectedCampaignCount > 0
                ? `Delete Avatar & Affect ${affectedCampaignCount} Campaign(s)`
                : "Delete Avatar"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Share modal */}
      {shareTarget && (
        <ShareAssetModal
          open={!!shareTarget}
          onOpenChange={(o) => !o && setShareTarget(null)}
          resourceType="avatar"
          resourceId={shareTarget.id}
          resourceName={shareTarget.name}
        />
      )}
      <SubmissionErrorDialog error={submissionError} onClose={() => setSubmissionError(null)} />
    </div>
  );
}
