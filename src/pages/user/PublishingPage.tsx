import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Link } from "react-router-dom";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { CalendarClock, RefreshCw, XCircle, Facebook, Instagram, Loader2, ExternalLink, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { format } from "date-fns";

type PostStatus = "draft" | "scheduled" | "publishing" | "partially_published" | "published" | "failed" | "cancelled";
type TargetStatus = "scheduled" | "publishing" | "retry_wait" | "published" | "failed" | "cancelled";

interface PostRow {
  id: string;
  campaign_id: string | null;
  campaign_asset_id: string | null;
  caption_snapshot: string;
  media_bucket: string | null;
  media_path: string | null;
  status: PostStatus;
  scheduled_at: string;
  scheduled_timezone: string;
  published_at: string | null;
  last_error: string | null;
  team_id: string | null;
  user_id: string;
  campaigns?: { name: string | null } | null;
  social_post_targets: TargetRow[];
}

interface TargetRow {
  id: string;
  platform: string;
  status: TargetStatus;
  caption_override: string | null;
  attempt_count: number;
  max_attempts: number;
  next_attempt_at: string;
  external_permalink: string | null;
  last_error: string | null;
  meta_error_code: number | null;
  published_at: string | null;
  meta_account_id: string;
  meta_accounts?: { account_name: string | null; platform: string } | null;
}

const STATUS_STYLES: Record<PostStatus | TargetStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  scheduled: "bg-blue-500/15 text-blue-500",
  publishing: "bg-amber-500/15 text-amber-500",
  retry_wait: "bg-amber-500/15 text-amber-500",
  partially_published: "bg-orange-500/15 text-orange-500",
  published: "bg-emerald-500/15 text-emerald-500",
  failed: "bg-red-500/15 text-red-500",
  cancelled: "bg-slate-500/15 text-slate-400",
};

function sanitizeError(msg: string | null | undefined): string {
  if (!msg) return "";
  // Strip anything token-shaped or url-with-token-shaped
  return msg
    .replace(/access_token=[^&\s]+/g, "access_token=***")
    .replace(/EAA[A-Za-z0-9]{20,}/g, "***")
    .slice(0, 260);
}

function StatusBadge({ status }: { status: PostStatus | TargetStatus }) {
  return <Badge variant="secondary" className={STATUS_STYLES[status] ?? ""}>{status.replace(/_/g, " ")}</Badge>;
}

const TAB_STATUSES: Record<string, PostStatus[]> = {
  upcoming: ["scheduled", "publishing", "partially_published"],
  published: ["published"],
  failed: ["failed"],
  cancelled: ["cancelled"],
};

export default function PublishingPage() {
  const { user, activeTeamId, isActiveTeamOwner, isActiveTeamAdmin } = useAuth();
  const qc = useQueryClient();
  const [tab, setTab] = useState<string>("upcoming");
  const [platformFilter, setPlatformFilter] = useState<string>("all");
  const [search, setSearch] = useState<string>("");
  const [detailPost, setDetailPost] = useState<PostRow | null>(null);
  const [cancelPost, setCancelPost] = useState<PostRow | null>(null);
  const [reschedulePost, setReschedulePost] = useState<PostRow | null>(null);
  const [rescheduleLocal, setRescheduleLocal] = useState<string>("");
  const [busy, setBusy] = useState<boolean>(false);

  const statuses = TAB_STATUSES[tab];

  const { data: posts = [], isLoading } = useQuery({
    queryKey: ["social-posts", { activeTeamId, statuses, platformFilter }],
    queryFn: async () => {
      let q = supabase
        .from("social_posts")
        .select(`
          id, campaign_id, campaign_asset_id, caption_snapshot, media_bucket, media_path,
          status, scheduled_at, scheduled_timezone, published_at, last_error, team_id, user_id,
          campaigns:campaign_id ( name ),
          social_post_targets ( id, platform, status, caption_override, attempt_count, max_attempts,
            next_attempt_at, external_permalink, last_error, meta_error_code, published_at,
            meta_account_id, meta_accounts:meta_account_id ( account_name, platform ) )
        `)
        .in("status", statuses)
        .order("scheduled_at", { ascending: tab === "upcoming" });
      q = activeTeamId ? q.eq("team_id", activeTeamId) : q.is("team_id", null).eq("user_id", user!.id);
      const { data, error } = await q;
      if (error) throw error;
      return (data as unknown as PostRow[]) ?? [];
    },
    enabled: !!user,
    refetchInterval: (query) => {
      const rows = query.state.data as PostRow[] | undefined;
      const active = rows?.some((r) => r.status === "publishing" || r.status === "partially_published");
      return active ? 5000 : false;
    },
  });

  const filtered = useMemo(() => {
    return (posts as PostRow[])
      .filter((p) => platformFilter === "all" || p.social_post_targets?.some((t) => t.platform === platformFilter))
      .filter((p) => !search.trim() || p.caption_snapshot.toLowerCase().includes(search.toLowerCase()) || (p.campaigns?.name ?? "").toLowerCase().includes(search.toLowerCase()));
  }, [posts, platformFilter, search]);

  // Team admins may also manage when the connection allows it. The backend
  // enforces the authoritative check via can_manage_social_post; the UI is
  // permissive here to show controls, and errors bubble up if the backend
  // ultimately denies.
  const canManagePost = (p: PostRow) => {
    if (!p.team_id) return p.user_id === user?.id;
    return isActiveTeamOwner || isActiveTeamAdmin;
  };

  const doCancel = async () => {
    if (!cancelPost) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("social_post_cancel", { p_post_id: cancelPost.id });
      if (error) throw error;
      const result = data as { in_flight_count?: number } | null;
      if ((result?.in_flight_count ?? 0) > 0) {
        toast.warning(`${result?.in_flight_count} destination(s) were mid-publish and were left running`);
      } else {
        toast.success("Post cancelled");
      }
      setCancelPost(null);
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not cancel");
    } finally {
      setBusy(false);
    }
  };

  const doReschedule = async () => {
    if (!reschedulePost) return;
    const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(rescheduleLocal);
    if (!m) { toast.error("Pick a valid date/time"); return; }
    const [, y, mo, d, h, mi] = m.map(Number) as any;
    const tz = reschedulePost.scheduled_timezone;
    const guess = Date.UTC(y, mo - 1, d, h, mi);
    const fmt = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour12: false,
      year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
    const parts = fmt.formatToParts(new Date(guess)).reduce<Record<string, string>>((a, p) => { if (p.type !== "literal") a[p.type] = p.value; return a; }, {});
    const asIf = Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour === "24" ? "0" : parts.hour), Number(parts.minute), Number(parts.second));
    const utc = new Date(guess - (asIf - guess));
    if (utc.getTime() < Date.now() + 60_000) { toast.error("Must be at least a minute in the future"); return; }
    setBusy(true);
    try {
      const { error } = await supabase.rpc("social_post_reschedule", {
        p_post_id: reschedulePost.id,
        p_new_utc: utc.toISOString(),
        p_new_tz: tz,
      });
      if (error) throw error;
      toast.success("Post rescheduled");
      setReschedulePost(null);
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not reschedule");
    } finally {
      setBusy(false);
    }
  };

  const doRetryTarget = async (_post: PostRow, target: TargetRow) => {
    setBusy(true);
    try {
      const { error } = await supabase.rpc("social_post_target_retry", { p_target_id: target.id });
      if (error) throw error;
      toast.success("Retry queued");
      qc.invalidateQueries({ queryKey: ["social-posts"] });
    } catch (e: any) {
      toast.error(e?.message ?? "Could not retry");
    } finally {
      setBusy(false);
    }
  };



  const displayTz = (iso: string, tz: string) => {
    try { return new Date(iso).toLocaleString("en-US", { timeZone: tz, dateStyle: "medium", timeStyle: "short" }); }
    catch { return new Date(iso).toLocaleString(); }
  };

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2"><CalendarClock className="h-6 w-6" /> Publishing</h1>
          <p className="text-sm text-muted-foreground">Scheduled and past social posts. Times shown in the timezone each post was scheduled in.</p>
        </div>
      </div>

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
          <TabsTrigger value="published">Published</TabsTrigger>
          <TabsTrigger value="failed">Failed</TabsTrigger>
          <TabsTrigger value="cancelled">Cancelled</TabsTrigger>
        </TabsList>

        <div className="flex flex-wrap gap-2 mt-4">
          <Select value={platformFilter} onValueChange={setPlatformFilter}>
            <SelectTrigger className="w-40"><SelectValue placeholder="Platform" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All platforms</SelectItem>
              <SelectItem value="facebook_page">Facebook</SelectItem>
              <SelectItem value="instagram">Instagram</SelectItem>
            </SelectContent>
          </Select>
          <Input placeholder="Search caption or campaign" className="max-w-sm" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>

        <TabsContent value={tab} className="mt-4">
          {isLoading ? (
            <div className="flex items-center justify-center py-10"><Loader2 className="h-5 w-5 animate-spin" /></div>
          ) : filtered.length === 0 ? (
            <div className="text-sm text-muted-foreground py-10 text-center">No posts in this view.</div>
          ) : (
            <div className="space-y-2">
              {filtered.map((p) => (
                <button
                  key={p.id}
                  onClick={() => setDetailPost(p)}
                  className="w-full text-left p-3 border border-border rounded-lg hover:bg-muted/30 transition flex items-start gap-3"
                >
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <StatusBadge status={p.status} />
                      <span className="text-sm text-muted-foreground">{displayTz(p.scheduled_at, p.scheduled_timezone)}</span>
                      <span className="text-xs text-muted-foreground">({p.scheduled_timezone})</span>
                    </div>
                    <div className="mt-1 text-sm line-clamp-2">{p.caption_snapshot}</div>
                    <div className="mt-2 flex items-center gap-2 flex-wrap text-xs text-muted-foreground">
                      {p.social_post_targets?.map((t) => (
                        <span key={t.id} className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-muted/60">
                          {t.platform === "instagram" ? <Instagram className="h-3 w-3" /> : <Facebook className="h-3 w-3" />}
                          {t.meta_accounts?.account_name ?? t.meta_account_id.slice(0, 6)}
                          <StatusBadge status={t.status} />
                        </span>
                      ))}
                      {p.campaign_id && p.campaigns?.name && (
                        <Link to={`/campaigns/${p.campaign_id}`} onClick={(e) => e.stopPropagation()} className="underline hover:text-foreground">
                          {p.campaigns.name}
                        </Link>
                      )}
                    </div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Detail */}
      <Dialog open={!!detailPost} onOpenChange={(o) => !o && setDetailPost(null)}>
        <DialogContent className="max-w-2xl">
          {detailPost && (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <StatusBadge status={detailPost.status} />
                  <span>Scheduled {displayTz(detailPost.scheduled_at, detailPost.scheduled_timezone)} ({detailPost.scheduled_timezone})</span>
                </DialogTitle>
              </DialogHeader>
              <div className="space-y-3 max-h-[60vh] overflow-y-auto">
                <div className="rounded-lg border p-3">
                  <div className="text-xs text-muted-foreground mb-1">Caption</div>
                  <pre className="text-xs whitespace-pre-wrap font-sans">{detailPost.caption_snapshot}</pre>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground mb-2">Per-destination status</div>
                  <div className="space-y-2">
                    {detailPost.social_post_targets?.map((t) => (
                      <div key={t.id} className="rounded-lg border p-3 space-y-1">
                        <div className="flex items-center gap-2">
                          {t.platform === "instagram" ? <Instagram className="h-4 w-4 text-pink-500" /> : <Facebook className="h-4 w-4 text-blue-500" />}
                          <span className="font-medium text-sm">{t.meta_accounts?.account_name ?? t.meta_account_id}</span>
                          <StatusBadge status={t.status} />
                          <span className="ml-auto text-xs text-muted-foreground">Attempts {t.attempt_count}/{t.max_attempts}</span>
                        </div>
                        {t.last_error && (
                          <div className="text-xs text-red-500 flex items-start gap-1">
                            <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                            <span>{sanitizeError(t.last_error)}</span>
                          </div>
                        )}
                        {t.external_permalink && (
                          <a href={t.external_permalink} target="_blank" rel="noreferrer" className="text-xs inline-flex items-center gap-1 text-primary underline">
                            <ExternalLink className="h-3 w-3" /> View on Meta
                          </a>
                        )}
                        {t.status === "failed" && canManagePost(detailPost) && (
                          <Button size="sm" variant="outline" onClick={() => doRetryTarget(detailPost, t)} className="gap-1">
                            <RefreshCw className="h-3 w-3" /> Retry
                          </Button>
                        )}



                      </div>
                    ))}
                  </div>
                </div>
              </div>
              <DialogFooter>
                {canManagePost(detailPost) && detailPost.status === "scheduled" && (
                  <>
                    <Button variant="outline" onClick={() => {
                      const d = new Date(detailPost.scheduled_at);
                      const pad = (n: number) => String(n).padStart(2, "0");
                      // Represent in the post's timezone
                      const fmt = new Intl.DateTimeFormat("en-CA", {
                        timeZone: detailPost.scheduled_timezone, hour12: false,
                        year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit"
                      });
                      const parts = fmt.formatToParts(d).reduce<Record<string, string>>((a, p) => { if (p.type !== "literal") a[p.type] = p.value; return a; }, {});
                      setRescheduleLocal(`${parts.year}-${parts.month}-${parts.day}T${parts.hour === "24" ? "00" : parts.hour}:${parts.minute}`);
                      setReschedulePost(detailPost); setDetailPost(null);
                    }}>
                      Reschedule
                    </Button>
                    <Button variant="destructive" onClick={() => { setCancelPost(detailPost); setDetailPost(null); }} className="gap-1">
                      <XCircle className="h-4 w-4" /> Cancel post
                    </Button>
                  </>
                )}
                <Button variant="secondary" onClick={() => setDetailPost(null)}>Close</Button>
              </DialogFooter>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* Cancel confirm */}
      <AlertDialog open={!!cancelPost} onOpenChange={(o) => !o && setCancelPost(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel this scheduled post?</AlertDialogTitle>
            <AlertDialogDescription>All unpublished destinations will be marked cancelled. Already-published destinations are unaffected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction onClick={doCancel}>Yes, cancel</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Reschedule */}
      <Dialog open={!!reschedulePost} onOpenChange={(o) => !o && setReschedulePost(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Reschedule post</DialogTitle>
          </DialogHeader>
          {reschedulePost && (
            <div className="space-y-3">
              <div className="text-xs text-muted-foreground">Timezone: {reschedulePost.scheduled_timezone}</div>
              <Input type="datetime-local" value={rescheduleLocal} onChange={(e) => setRescheduleLocal(e.target.value)} />
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" onClick={() => setReschedulePost(null)}>Cancel</Button>
            <Button onClick={doReschedule}>Save new time</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
