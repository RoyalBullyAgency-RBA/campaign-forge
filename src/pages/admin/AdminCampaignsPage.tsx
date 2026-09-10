import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageHeader } from "@/components/shared/PageHeader";
import { EmptyState } from "@/components/shared/EmptyState";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { LoadingState } from "@/components/shared/LoadingState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Badge } from "@/components/ui/badge";
import {
  Megaphone, Search, Trash2, Download, ChevronRight,
  FileText, ExternalLink
} from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { toast } from "sonner";
import { logActivity } from "@/lib/activity";
import { sanitizeIssueText } from "@/lib/jobIssues";

type Campaign = {
  id: string;
  name: string;
  status: string;
  user_id: string;
  objective: string | null;
  latest_zip_status: string;
  latest_zip_path: string | null;
  current_version_number: number;
  created_at: string;
  updated_at: string;
};

type CampaignAsset = {
  id: string;
  asset_type: string;
  title: string;
  status: string;
  version_number: number;
  created_at: string;
};

const STATUSES = ["draft", "generating", "completed", "failed", "archived"];

export default function AdminCampaignsPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedCampaign, setSelectedCampaign] = useState<Campaign | null>(null);
  const [deletingCampaignId, setDeletingCampaignId] = useState<string | null>(null);

  const { data: campaigns = [], isLoading } = useQuery({
    queryKey: ["admin-campaigns", statusFilter],
    queryFn: async () => {
      let q = supabase.from("campaigns").select("*").order("created_at", { ascending: false }).limit(200);
      if (statusFilter !== "all") q = q.eq("status", statusFilter);
      const { data, error } = await q;
      if (error) throw error;
      return (data ?? []) as Campaign[];
    },
  });

  const userIds = Array.from(new Set(campaigns.map((c) => c.user_id)));
  const { data: profileMap = {} } = useQuery({
    queryKey: ["admin-campaigns-profiles", userIds.sort().join(",")],
    queryFn: async () => {
      if (userIds.length === 0) return {} as Record<string, { full_name: string | null; email: string | null }>;
      const { data } = await supabase.from("profiles").select("id, full_name, email").in("id", userIds);
      const map: Record<string, { full_name: string | null; email: string | null }> = {};
      (data ?? []).forEach((p: any) => { map[p.id] = { full_name: p.full_name, email: p.email }; });
      return map;
    },
    enabled: userIds.length > 0,
  });

  const displayUser = (uid: string) => {
    const p = profileMap[uid];
    return p?.full_name?.trim() || p?.email || `${uid.slice(0, 8)}…`;
  };

  const { data: selectedAssets = [] } = useQuery({
    queryKey: ["admin-campaign-assets", selectedCampaign?.id],
    queryFn: async () => {
      if (!selectedCampaign) return [];
      const { data } = await supabase.from("campaign_assets").select("id, asset_type, title, status, version_number, created_at")
        .eq("campaign_id", selectedCampaign.id).order("asset_type");
      return (data ?? []) as CampaignAsset[];
    },
    enabled: !!selectedCampaign,
  });

  const { data: selectedLogs = [] } = useQuery({
    queryKey: ["admin-campaign-logs", selectedCampaign?.id],
    queryFn: async () => {
      if (!selectedCampaign) return [];
      const { data } = await supabase.from("generation_logs").select("id, event_type, level, message, created_at")
        .eq("campaign_id", selectedCampaign.id).order("created_at", { ascending: false }).limit(20);
      return data ?? [];
    },
    enabled: !!selectedCampaign,
  });

  const deleteMutation = useMutation({
    mutationFn: async (campaignId: string) => {
      await supabase.from("campaign_assets").delete().eq("campaign_id", campaignId);
      await supabase.from("campaign_asset_versions").delete().eq("campaign_id", campaignId);
      await supabase.from("campaign_inputs").delete().eq("campaign_id", campaignId);
      const { error } = await supabase.from("campaigns").delete().eq("id", campaignId);
      if (error) throw error;
      if (user) {
        await logActivity({ actorUserId: user.id, entityType: "campaign", entityId: campaignId, action: "admin_delete_campaign" });
      }
    },
    onSuccess: () => {
      toast.success("Campaign deleted");
      setSelectedCampaign(null);
      queryClient.invalidateQueries({ queryKey: ["admin-campaigns"] });
    },
    onError: (err: any) => toast.error(`Operation failed: ${err.message}`),
  });

  const filtered = campaigns.filter((c) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return c.name.toLowerCase().includes(s) || displayUser(c.user_id).toLowerCase().includes(s);
  });

  const levelColor = (l: string) =>
    l === "error" ? "text-destructive" : l === "warn" ? "text-warning" : "text-muted-foreground";

  if (isLoading) return <LoadingState message="Loading campaigns..." />;

  return (
    <div className="space-y-6">
      <PageHeader title="All Campaigns" description="View and manage campaigns across all users" />

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search campaigns..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9 bg-card border-border" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-40 bg-card border-border"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            {STATUSES.map((s) => <SelectItem key={s} value={s}>{s.charAt(0).toUpperCase() + s.slice(1)}</SelectItem>)}
          </SelectContent>
        </Select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Megaphone} title="No campaigns" description="No campaigns match the filters." />
      ) : (
        <Card className="bg-card border-border overflow-hidden">
          <Table>
            <TableHeader>
              <TableRow className="border-border hover:bg-transparent">
                <TableHead>Name</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="hidden sm:table-cell">Export</TableHead>
                <TableHead className="hidden sm:table-cell">User</TableHead>
                <TableHead className="hidden md:table-cell">Version</TableHead>
                <TableHead className="hidden md:table-cell">Created</TableHead>
                 <TableHead className="w-10" />
                 <TableHead className="w-10" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((c) => (
                <TableRow key={c.id} className="border-border cursor-pointer hover:bg-muted/50" onClick={() => setSelectedCampaign(c)}>
                  <TableCell className="font-medium text-foreground">{c.name}</TableCell>
                  <TableCell><StatusBadge status={c.status} /></TableCell>
                  <TableCell className="hidden sm:table-cell"><StatusBadge status={c.latest_zip_status} /></TableCell>
                  <TableCell className="hidden sm:table-cell text-xs text-muted-foreground">{displayUser(c.user_id)}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs text-muted-foreground">v{c.current_version_number}</TableCell>
                  <TableCell className="hidden md:table-cell text-xs text-muted-foreground">{formatDistanceToNow(new Date(c.created_at), { addSuffix: true })}</TableCell>
                   <TableCell>
                     <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={(e) => { e.stopPropagation(); navigate(`/campaigns/${c.id}`); }}>
                       <ExternalLink className="h-4 w-4 text-muted-foreground" />
                     </Button>
                   </TableCell>
                   <TableCell><ChevronRight className="h-4 w-4 text-muted-foreground" /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Card>
      )}

      {/* Campaign Detail Drawer */}
      <Sheet open={!!selectedCampaign} onOpenChange={(o) => !o && setSelectedCampaign(null)}>
        <SheetContent className="w-full sm:max-w-lg bg-background border-border overflow-hidden flex flex-col">
          <SheetHeader><SheetTitle className="text-foreground">Campaign Detail</SheetTitle></SheetHeader>
          {selectedCampaign && (
            <ScrollArea className="flex-1 -mx-6 px-6">
              <div className="space-y-6 pb-6">
                <div className="space-y-3">
                  <h3 className="text-lg font-bold text-foreground">{selectedCampaign.name}</h3>
                  <div className="flex gap-2 flex-wrap">
                    <StatusBadge status={selectedCampaign.status} />
                    <Badge variant="outline" className="text-xs">v{selectedCampaign.current_version_number}</Badge>
                    <StatusBadge status={selectedCampaign.latest_zip_status} />
                  </div>
                  {selectedCampaign.objective && (
                    <p className="text-sm text-muted-foreground">{selectedCampaign.objective}</p>
                  )}
                  <div className="text-xs text-muted-foreground space-y-1">
                    <p>User: <span className="text-foreground">{displayUser(selectedCampaign.user_id)}</span></p>
                    <p>Created: {format(new Date(selectedCampaign.created_at), "PPpp")}</p>
                    <p>Updated: {format(new Date(selectedCampaign.updated_at), "PPpp")}</p>
                  </div>
                </div>

                {/* Assets */}
                <div>
                  <h4 className="text-sm font-medium text-foreground mb-3 flex items-center gap-2">
                    <FileText className="h-4 w-4" /> Assets ({selectedAssets.length})
                  </h4>
                  {selectedAssets.length > 0 ? (
                    <div className="space-y-2">
                      {selectedAssets.map((a) => (
                        <div key={a.id} className="flex items-center justify-between bg-muted/30 rounded-lg px-3 py-2">
                          <div>
                            <p className="text-sm text-foreground">{a.title}</p>
                            <p className="text-[10px] text-muted-foreground font-mono">{a.asset_type}</p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-[10px]">v{a.version_number}</Badge>
                            <StatusBadge status={a.status} />
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No assets.</p>
                  )}
                </div>

                {/* Logs */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h4 className="text-sm font-medium text-foreground">Recent Logs</h4>
                    {selectedLogs.length > 0 && (
                      <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground gap-1"
                        onClick={async () => {
                          const { error } = await supabase.from("generation_logs").delete().eq("campaign_id", selectedCampaign!.id);
                          if (error) toast.error(error.message);
                          else { toast.success("Logs cleared"); queryClient.invalidateQueries({ queryKey: ["admin-campaign-logs", selectedCampaign?.id] }); }
                        }}>
                        <Trash2 className="h-3 w-3" /> Clear
                      </Button>
                    )}
                  </div>
                  {selectedLogs.length > 0 ? (
                    <div className="space-y-0 border-l-2 border-border ml-2">
                      {selectedLogs.map((log) => (
                        <div key={log.id} className="pl-4 pb-3 relative">
                          <div className="absolute -left-[5px] top-1.5 h-2 w-2 rounded-full bg-border" />
                          <div className="flex items-center gap-2">
                            <span className={`text-xs font-mono font-semibold ${levelColor(log.level)}`}>[{log.level.toUpperCase()}]</span>
                            <span className="text-xs text-muted-foreground">{format(new Date(log.created_at), "HH:mm:ss")}</span>
                          </div>
                          <p className="text-xs text-foreground">{sanitizeIssueText(log.message) ?? log.message}</p>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-muted-foreground">No logs.</p>
                  )}
                </div>

                {/* Actions */}
                <div className="flex gap-2">
                  <Button
                    variant="destructive"
                    size="sm"
                    onClick={() => setDeletingCampaignId(selectedCampaign.id)}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4 mr-1" /> Delete Campaign
                  </Button>
                </div>
              </div>
            </ScrollArea>
          )}
        </SheetContent>
      </Sheet>
      {/* Delete Confirmation */}
      <AlertDialog open={!!deletingCampaignId} onOpenChange={(o) => !o && setDeletingCampaignId(null)}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Delete Campaign</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This will permanently delete this campaign and all its assets, versions, and inputs. This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deletingCampaignId) {
                  deleteMutation.mutate(deletingCampaignId);
                  setDeletingCampaignId(null);
                }
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
