import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { fetchCampaignProfilePin } from "@/lib/peopleProfilesApi";
import { hasUnresolvedJobIssue } from "@/lib/jobIssues";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { CampaignCard } from "@/components/campaigns/CampaignCard";
import { CampaignEditForm } from "@/components/campaigns/CampaignEditForm";
import { CreateCampaignWizard } from "@/components/campaigns/CreateCampaignWizard";
import { ShareAssetModal } from "@/components/team/ShareAssetModal";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Plus, Search, Megaphone, Share2 } from "lucide-react";
import { toast } from "sonner";

type SortOption = "newest" | "oldest" | "name";
type FilterStatus = "all" | "draft" | "queued" | "generating" | "completed" | "failed" | "archived";

export default function CampaignsPage() {
  const { user, activeTeamId, isActiveTeamOwner } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortOption>("newest");
  const [statusFilter, setStatusFilter] = useState<FilterStatus>("all");
  const [memberFilter, setMemberFilter] = useState<string>("all");
  const [showCreate, setShowCreate] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; name: string } | null>(null);

  const mode: "personal" | "owner" | "member" =
    !activeTeamId ? "personal" : isActiveTeamOwner ? "owner" : "member";

  const { data: teamMemberProfiles = [] } = useQuery({
    queryKey: ["team-member-profiles", activeTeamId],
    enabled: mode === "owner" && !!activeTeamId,
    queryFn: async () => {
      const { data: ids } = await supabase.rpc("get_team_member_ids", { p_team_id: activeTeamId! });
      const memberIds = (ids ?? []).map((r: any) => r.user_id).filter((id: string) => id !== user!.id);
      if (memberIds.length === 0) return [];
      const { data } = await supabase.from("profiles").select("id, full_name, avatar_url, email").in("id", memberIds);
      return data ?? [];
    },
  });

  const { data: campaigns = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["campaigns", mode, activeTeamId, user?.id],
    queryFn: async () => {
      let userIds: string[] = [user!.id];
      if (mode === "owner") {
        const { data: ids } = await supabase.rpc("get_team_member_ids", { p_team_id: activeTeamId! });
        userIds = Array.from(new Set([user!.id, ...(ids ?? []).map((r: any) => r.user_id)]));
      }
      const { data: campaignRows, error } = await supabase
        .from("campaigns")
        .select("*, avatars(name), products(name)")
        .in("user_id", userIds)
        .order("created_at", { ascending: false });
      if (error) throw error;

      const ids = (campaignRows ?? []).map((c: any) => c.id);
      const [{ data: jobRows }, { data: imageRows }] = await Promise.all([
        ids.length ? supabase.from("automation_jobs").select("campaign_id, status, last_error").in("campaign_id", ids).limit(2000) : Promise.resolve({ data: [] as any[] }),
        ids.length ? supabase.from("campaign_asset_images").select("campaign_id, status").in("campaign_id", ids).limit(2000) : Promise.resolve({ data: [] as any[] }),
      ]);

      const issueCounts: Record<string, number> = {};
      for (const job of jobRows ?? []) {
        if (!job.campaign_id || !hasUnresolvedJobIssue(job)) continue;
        issueCounts[job.campaign_id] = (issueCounts[job.campaign_id] || 0) + 1;
      }
      for (const image of imageRows ?? []) {
        if (image.status === "failed") issueCounts[image.campaign_id] = (issueCounts[image.campaign_id] || 0) + 1;
      }

      return (campaignRows ?? []).map((c: any) => ({
        ...c,
        hasErrors: (issueCounts[c.id] ?? 0) > 0,
        errorCount: issueCounts[c.id] ?? 0,
      }));
    },
    enabled: !!user?.id,
  });

  const { data: sharedCampaigns = [] } = useQuery({
    queryKey: ["campaigns-shared", user?.id],
    enabled: mode === "member" && !!user?.id,
    queryFn: async () => {
      const { data: shares } = await supabase
        .from("asset_shares")
        .select("resource_id, shared_by")
        .eq("shared_with", user!.id)
        .eq("resource_type", "campaign");
      const ids = (shares ?? []).map((s: any) => s.resource_id);
      if (ids.length === 0) return [];
      const sharerMap = new Map((shares ?? []).map((s: any) => [s.resource_id, s.shared_by]));
      const { data: cs } = await supabase.from("campaigns").select("*, avatars(name), products(name)").in("id", ids);
      const sharerIds = Array.from(new Set([...sharerMap.values()] as string[]));
      const { data: profiles } = await supabase.from("profiles").select("id, full_name, avatar_url").in("id", sharerIds);
      const profMap = new Map((profiles ?? []).map((p: any) => [p.id, p]));
      return (cs ?? []).map((c: any) => ({ ...c, _ownerInfo: profMap.get(sharerMap.get(c.id) as string) ?? null }));
    },
  });

  const { data: assetCounts = {} } = useQuery({
    queryKey: ["campaign-asset-counts", campaigns.map((c: any) => c.id).join(",")],
    queryFn: async () => {
      const ids = campaigns.map((c) => c.id);
      if (ids.length === 0) return {};
      const { data } = await supabase.from("campaign_assets").select("campaign_id").in("campaign_id", ids);
      const counts: Record<string, number> = {};
      data?.forEach((a: any) => { counts[a.campaign_id] = (counts[a.campaign_id] || 0) + 1; });
      return counts;
    },
    enabled: campaigns.length > 0,
  });

  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["campaigns"] });
    qc.invalidateQueries({ queryKey: ["dashboard"] });
  };

  const updateMutation = useMutation({
    mutationFn: async ({ id, data }: { id: string; data: { name: string; objective?: string | undefined; notes?: string | undefined } }) => {
      const { error } = await supabase.from("campaigns").update({ name: data.name, objective: data.objective || null, notes: data.notes || null }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Campaign updated"); const eid = editingCampaign?.id; setEditingCampaign(null); invalidate(); logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: eid, action: "updated" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const archiveMutation = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("campaigns").update({ status: "archived" }).eq("id", id); if (error) throw error; },
    onSuccess: (_, id) => { toast.success("Campaign archived"); invalidate(); logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: id, action: "archived" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => { const { error } = await supabase.from("campaigns").delete().eq("id", id); if (error) throw error; },
    onSuccess: () => { toast.success("Campaign deleted"); const did = deletingId; setDeletingId(null); invalidate(); logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: did!, action: "deleted" }); },
    onError: (err: any) => toast.error(err.message),
  });

  const duplicateMutation = useMutation({
    mutationFn: async (source: any) => {
      // Carry the pinned People Profile version over only when the copy's owner
      // may still use it; otherwise the copy starts with no Content Voice.
      let pinnedVersionId: string | null = null;
      let pinDropped = false;
      if (source.people_profile_version_id) {
        try {
          const pin = await fetchCampaignProfilePin(source.people_profile_version_id);
          if (pin && pin.availability === "active") pinnedVersionId = pin.version_id;
          else pinDropped = true;
        } catch {
          pinDropped = true;
        }
      }

      const { error } = await supabase.from("campaigns").insert([{
        user_id: user!.id, name: `${source.name} (Copy)`, avatar_id: source.avatar_id, product_id: source.product_id,
        objective: source.objective, channel_mix: source.channel_mix, generation_mode: source.generation_mode, notes: source.notes,
        people_profile_version_id: pinnedVersionId,
      } as any]);
      if (error) throw error;
      return { pinDropped };
    },
    onSuccess: (res) => {
      toast.success("Campaign duplicated");
      if (res?.pinDropped) {
        toast.warning("The People Profile could not be carried over. Choose one on the new campaign.");
      }
      invalidate();
    },
    onError: (err: any) => toast.error(err.message),
  });

  const memberProfilesById = new Map(teamMemberProfiles.map((p: any) => [p.id, p]));

  const filtered = useMemo(() => {
    let list = campaigns;
    if (mode === "owner") {
      if (memberFilter === "mine") list = list.filter((c) => c.user_id === user!.id);
      else if (memberFilter !== "all") list = list.filter((c) => c.user_id === memberFilter);
    }
    return list
      .filter((c) => {
        if (statusFilter !== "all" && c.status !== statusFilter) return false;
        if (!search) return true;
        const q = search.toLowerCase();
        return c.name.toLowerCase().includes(q) || (c.objective ?? "").toLowerCase().includes(q);
      })
      .sort((a, b) => {
        if (sort === "name") return a.name.localeCompare(b.name);
        if (sort === "oldest") return new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
  }, [campaigns, mode, memberFilter, user, statusFilter, search, sort]);

  if (isLoading) return <LoadingState message="Loading campaigns..." />;
  if (isError) return <ErrorState onRetry={refetch} />;

  const ownCampaigns = filtered.filter((c) => c.user_id === user!.id);
  const memberGroups = new Map<string, any[]>();
  for (const c of filtered) {
    if (c.user_id === user!.id) continue;
    const arr = memberGroups.get(c.user_id) ?? [];
    arr.push(c);
    memberGroups.set(c.user_id, arr);
  }

  const renderCard = (c: any, opts: { readOnly?: boolean; ownerInfo?: any } = {}) => (
    <CampaignCard
      key={c.id} campaign={c}
      avatarName={c.avatars?.name} productName={c.products?.name}
      assetCount={assetCounts[c.id] ?? 0}
      onClick={() => { navigate(`/campaigns/${c.id}`); }}
      onEdit={opts.readOnly ? undefined : () => { setEditingCampaign(c); }}
      onDuplicate={opts.readOnly ? undefined : () => { duplicateMutation.mutate(c); }}
      onArchive={opts.readOnly ? undefined : () => { archiveMutation.mutate(c.id); }}
      onDelete={opts.readOnly ? undefined : () => { setDeletingId(c.id); }}
      onShare={!opts.readOnly && activeTeamId && isActiveTeamOwner ? () => { setShareTarget({ id: c.id, name: c.name }); } : undefined}
      readOnly={opts.readOnly}
      ownerInfo={opts.ownerInfo}
    />
  );

  return (
    <div>
      <PageHeader title="Campaigns" description="Combine avatars and products to generate marketing assets">
        <Button onClick={() => { setShowCreate(true); }} className="gradient-primary text-primary-foreground gap-2">
          <Plus className="h-4 w-4" /> New Campaign
        </Button>
      </PageHeader>

      {mode === "owner" && (campaigns.length > 0 || teamMemberProfiles.length > 0) && (
        <div className="flex flex-col sm:flex-row gap-3 mb-4">
          {teamMemberProfiles.length <= 3 ? (
            <Tabs value={memberFilter} onValueChange={setMemberFilter}>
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
              <Tabs value={memberFilter === "mine" ? "mine" : "all"} onValueChange={(v) => { if (v === "all" || v === "mine") setMemberFilter(v); }}>
                <TabsList className="bg-muted">
                  <TabsTrigger value="all">All Members</TabsTrigger>
                  <TabsTrigger value="mine">Mine</TabsTrigger>
                </TabsList>
              </Tabs>
              <Select value={teamMemberProfiles.find((m: any) => m.id === memberFilter) ? memberFilter : ""} onValueChange={(v) => { setMemberFilter(v); }}>
                <SelectTrigger className="w-[200px] bg-card border-border"><SelectValue placeholder="Filter by member..." /></SelectTrigger>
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

      {(campaigns.length > 0 || sharedCampaigns.length > 0) && (
        <div className="flex flex-col sm:flex-row gap-3 mb-6">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => { setSearch(e.target.value); }} placeholder="Search campaigns..." className="pl-10 bg-card border-border" />
          </div>
          <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v as FilterStatus); }}>
            <SelectTrigger className="w-full sm:w-[140px] bg-card border-border"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="all">All statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="queued">Queued</SelectItem>
              <SelectItem value="generating">Generating</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="archived">Archived</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sort} onValueChange={(v) => { setSort(v as SortOption); }}>
            <SelectTrigger className="w-full sm:w-[140px] bg-card border-border"><SelectValue /></SelectTrigger>
            <SelectContent className="bg-card border-border">
              <SelectItem value="newest">Newest</SelectItem>
              <SelectItem value="oldest">Oldest</SelectItem>
              <SelectItem value="name">Name A–Z</SelectItem>
            </SelectContent>
          </Select>
        </div>
      )}

      {filtered.length === 0 && campaigns.length === 0 && sharedCampaigns.length === 0 ? (
        <EmptyState icon={Megaphone} title="No campaigns yet" description="Create an avatar and product first, then generate your first campaign." actionLabel="Create Campaign" onAction={() => { setShowCreate(true); }} />
      ) : filtered.length === 0 && (mode !== "member" || sharedCampaigns.length === 0) ? (
        <EmptyState icon={Search} title="No results" description="Try a different search or filter." />
      ) : mode === "owner" && memberFilter === "all" ? (
        <div className="space-y-8">
          {ownCampaigns.length > 0 && (
            <div>
              <h2 className="text-sm font-semibold text-foreground mb-3">Your Campaigns</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {ownCampaigns.map((c) => renderCard(c))}
              </div>
            </div>
          )}
          {[...memberGroups.entries()].map(([memberId, list]) => {
            const profile = memberProfilesById.get(memberId);
            return (
              <div key={memberId}>
                <h2 className="text-sm font-semibold text-foreground mb-3">
                  Member: <span className="text-muted-foreground">{profile?.full_name ?? profile?.email ?? "Unknown"}</span>
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {list.map((c) => renderCard(c, { readOnly: true, ownerInfo: profile }))}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((c) => {
            const isOwn = c.user_id === user!.id;
            const profile = isOwn ? null : memberProfilesById.get(c.user_id);
            return renderCard(c, { readOnly: !isOwn, ownerInfo: profile });
          })}
        </div>
      )}

      {mode === "member" && sharedCampaigns.length > 0 && (
        <div className="mt-8">
          <Accordion type="single" collapsible defaultValue="shared">
            <AccordionItem value="shared" className="border-border">
              <AccordionTrigger className="text-sm font-semibold text-foreground hover:no-underline">
                <span className="flex items-center gap-2">
                  <Share2 className="h-4 w-4" /> Shared With Me ({sharedCampaigns.length})
                </span>
              </AccordionTrigger>
              <AccordionContent>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 pt-2">
                  {sharedCampaigns.map((c: any) => renderCard(c, { readOnly: true, ownerInfo: c._ownerInfo }))}
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      )}

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="bg-background border-border max-w-6xl w-[95vw] max-h-[90vh] p-0 overflow-hidden flex flex-col">
          <DialogHeader className="px-6 pt-6 pb-3 shrink-0 border-b border-border">
            <DialogTitle className="text-foreground">New Campaign</DialogTitle>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4">
            <CreateCampaignWizard onComplete={(id) => { setShowCreate(false); invalidate(); navigate(`/campaigns/${id}`, { state: { promptGenerate: true } }); }} onCancel={() => { setShowCreate(false); }} />
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingCampaign} onOpenChange={(o) => { if (!o) setEditingCampaign(null); }}>
        <DialogContent className="bg-background border-border max-w-lg">
          <DialogHeader><DialogTitle className="text-foreground">Edit Campaign</DialogTitle></DialogHeader>
          {editingCampaign && (
            <CampaignEditForm initialData={editingCampaign} onSubmit={async (d) => { await updateMutation.mutateAsync({ id: editingCampaign.id, data: { name: d.name, objective: d.objective, notes: d.notes } }); }} onCancel={() => { setEditingCampaign(null); }} isSubmitting={updateMutation.isPending} />
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!deletingId} onOpenChange={(o) => { if (!o) setDeletingId(null); }}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete Campaign</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">This will permanently delete this campaign and all its assets.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deletingId) deleteMutation.mutate(deletingId); }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {shareTarget && (
        <ShareAssetModal
          open={!!shareTarget}
          onOpenChange={(o) => { if (!o) setShareTarget(null); }}
          resourceType="campaign"
          resourceId={shareTarget.id}
          resourceName={shareTarget.name}
        />
      )}
    </div>
  );
}
