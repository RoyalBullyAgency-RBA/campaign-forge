import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Badge } from "@/components/ui/badge";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Facebook, Instagram, Loader2, AlertTriangle, Info, Settings as SettingsIcon, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Link, useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface CaptionItem {
  index: number;
  primary_angle?: string;
  caption_text: string;
  cta_text: string;
  hashtags: string[];
  platform_fit?: string[];
  tone_style?: string;
}

interface AssetImageLite {
  id: string;
  file_path: string | null;
  public_url: string | null;
  status: string;
  variation_index: number;
}

interface MetaAccountLite {
  id: string;
  platform: string;
  account_name: string;
  username: string | null;
  profile_picture_url: string | null;
  can_publish: boolean;
  is_selected: boolean;
  status: string;
  connection_id: string;
}

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  campaignAssetId: string;
  caption: CaptionItem;
  image: AssetImageLite | undefined;
  onScheduled?: (postId: string) => void;
}

const IG_CAPTION_MAX = 2200;
const IG_HASHTAG_MAX = 30;
const MIN_LEAD_MINUTES = 2;

function buildInitialCaption(c: CaptionItem): string {
  const parts: string[] = [];
  if (c.caption_text?.trim()) parts.push(c.caption_text.trim());
  if (c.cta_text?.trim()) parts.push(c.cta_text.trim());
  if (c.hashtags?.length) parts.push(c.hashtags.map((h) => (h.startsWith("#") ? h : `#${h}`)).join(" "));
  return parts.join("\n\n");
}

function countHashtags(text: string): number {
  return (text.match(/#[\w\d_]+/g) ?? []).length;
}

function browserTimezone(): string {
  try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch { return "UTC"; }
}

function toDateTimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/**
 * Convert a "YYYY-MM-DDTHH:mm" wall-clock value interpreted in `tz` into a UTC
 * Date. Uses formatToParts with the intended timezone to find the correct
 * offset, including DST boundaries.
 */
function wallClockInTzToUtc(local: string, tz: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const [, y, mo, d, h, mi] = m.map(Number) as unknown as [string, number, number, number, number, number];
  // Guess: pretend the numbers are UTC, compute what they'd render as in tz,
  // then correct the offset.
  const guess = Date.UTC(y as unknown as number, (mo as number) - 1, d as number, h as number, mi as number);
  const fmt = new Intl.DateTimeFormat("en-US", {
    timeZone: tz, hour12: false,
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
  const parts = fmt.formatToParts(new Date(guess)).reduce<Record<string, string>>((acc, p) => {
    if (p.type !== "literal") acc[p.type] = p.value; return acc;
  }, {});
  const asIfInTz = Date.UTC(
    Number(parts.year), Number(parts.month) - 1, Number(parts.day),
    Number(parts.hour === "24" ? "0" : parts.hour), Number(parts.minute), Number(parts.second),
  );
  const offset = asIfInTz - guess; // ms
  return new Date(guess - offset);
}

export function ScheduleSocialDialog({ open, onOpenChange, campaignId, campaignAssetId, caption, image, onScheduled }: Props) {
  const { user, activeTeamId, isActiveTeamOwner, isActiveTeamAdmin } = useAuth();
  const navigate = useNavigate();
  const [step, setStep] = useState(1);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  const [captionText, setCaptionText] = useState<string>(buildInitialCaption(caption));
  const [connection, setConnection] = useState<{ id: string; status: string; allow_team_admin_publishing: boolean; team_id: string | null } | null>(null);
  const [accounts, setAccounts] = useState<MetaAccountLite[]>([]);
  const [teamOwnerId, setTeamOwnerId] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [perTargetOverrides, setPerTargetOverrides] = useState<Record<string, string>>({});

  const [timing, setTiming] = useState<"now" | "later">("now");
  const [tz] = useState<string>(browserTimezone());
  const [localWhen, setLocalWhen] = useState<string>(() => {
    const d = new Date(Date.now() + 15 * 60 * 1000);
    d.setSeconds(0, 0);
    return toDateTimeLocal(d);
  });

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setCaptionText(buildInitialCaption(caption));
    setSelectedIds([]);
    setPerTargetOverrides({});
    setTiming("now");
  }, [open, caption]);

  useEffect(() => {
    if (!open || !user) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        let q = supabase.from("meta_connections")
          .select("id, status, allow_team_admin_publishing, team_id, user_id")
          .neq("status", "disconnected")
          .order("created_at", { ascending: false })
          .limit(1);
        q = activeTeamId ? q.eq("team_id", activeTeamId) : q.is("team_id", null).eq("user_id", user.id);
        const { data: conn } = await q.maybeSingle();
        if (cancelled) return;
        setConnection(conn as any ?? null);

        if (activeTeamId) {
          const { data: team } = await supabase.from("teams").select("owner_id").eq("id", activeTeamId).maybeSingle();
          if (!cancelled) setTeamOwnerId((team?.owner_id as string) ?? null);
        } else {
          setTeamOwnerId(null);
        }

        if (conn?.id) {
          const { data: rows } = await supabase.from("meta_accounts")
            .select("id, platform, account_name, username, profile_picture_url, can_publish, is_selected, status, connection_id")
            .eq("connection_id", conn.id)
            .order("platform");
          if (!cancelled) setAccounts((rows as MetaAccountLite[]) ?? []);
        } else {
          setAccounts([]);
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, [open, user, activeTeamId]);

  const canPublishHere = useMemo(() => {
    if (!connection) return false;
    if (!connection.team_id) return true; // individual
    if (teamOwnerId && teamOwnerId === user?.id) return true;
    if (isActiveTeamAdmin && connection.allow_team_admin_publishing) return true;
    return false;
  }, [connection, teamOwnerId, user, isActiveTeamAdmin]);

  const eligibleAccounts = useMemo(
    () => accounts.filter((a) => a.status === "active" && a.can_publish && a.is_selected),
    [accounts],
  );

  const selectedAccounts = useMemo(
    () => eligibleAccounts.filter((a) => selectedIds.includes(a.id)),
    [eligibleAccounts, selectedIds],
  );

  const hasInstagramTarget = selectedAccounts.some((a) => a.platform === "instagram");

  const captionLength = captionText.length;
  const hashtagCount = countHashtags(captionText);

  // Instagram-stricter validation when IG is a destination.
  const captionValidation = useMemo(() => {
    const errs: string[] = [];
    if (!captionText.trim()) errs.push("Caption cannot be empty.");
    if (hasInstagramTarget) {
      if (captionLength > IG_CAPTION_MAX) errs.push(`Instagram caption maximum is ${IG_CAPTION_MAX} characters.`);
      if (hashtagCount > IG_HASHTAG_MAX) errs.push(`Instagram allows at most ${IG_HASHTAG_MAX} hashtags.`);
    }
    for (const [aid, ov] of Object.entries(perTargetOverrides)) {
      const acc = selectedAccounts.find((a) => a.id === aid);
      if (!acc || !ov) continue;
      if (acc.platform === "instagram") {
        if (ov.length > IG_CAPTION_MAX) errs.push(`Override for ${acc.account_name} exceeds ${IG_CAPTION_MAX} characters.`);
        if (countHashtags(ov) > IG_HASHTAG_MAX) errs.push(`Override for ${acc.account_name} exceeds ${IG_HASHTAG_MAX} hashtags.`);
      }
    }
    return errs;
  }, [captionText, captionLength, hashtagCount, hasInstagramTarget, perTargetOverrides, selectedAccounts]);

  const imageReady = !!image && image.status === "completed" && !!image.file_path;

  // ── Timing ────────────────────────────────────────────────────────────
  const scheduledDate = useMemo(() => {
    if (timing === "now") return new Date();
    return wallClockInTzToUtc(localWhen, tz);
  }, [timing, localWhen, tz]);

  const timingError = useMemo(() => {
    if (timing === "now") return null;
    if (!scheduledDate) return "Pick a valid date and time.";
    const minMs = Date.now() + MIN_LEAD_MINUTES * 60 * 1000;
    if (scheduledDate.getTime() < minMs) return `Schedule at least ${MIN_LEAD_MINUTES} minutes in the future.`;
    return null;
  }, [timing, scheduledDate]);

  const canProceedStep1 = imageReady && captionValidation.length === 0;
  const canProceedStep2 = eligibleAccounts.length > 0 && selectedIds.length > 0 && canPublishHere;
  const canProceedStep3 = !timingError && !!scheduledDate;

  const submit = async () => {
    if (!scheduledDate) return;
    setSubmitting(true);
    try {
      const destinations = selectedAccounts.map((a) => ({
        meta_account_id: a.id,
        caption_override: perTargetOverrides[a.id]?.trim() || null,
      }));
      const { data, error } = await supabase.functions.invoke("social-schedule-post", {
        body: {
          campaign_id: campaignId,
          campaign_asset_id: campaignAssetId,
          campaign_asset_image_id: image!.id,
          team_id: activeTeamId ?? null,
          title: caption.primary_angle?.slice(0, 120) ?? null,
          caption_snapshot: captionText,
          ai_generated: true,
          scheduled_at: scheduledDate.toISOString(),
          scheduled_timezone: tz,
          destinations,
        },
      });
      if (error || (data as any)?.error) {
        toast.error((data as any)?.error ?? error?.message ?? "Could not schedule post");
        return;
      }
      toast.success(timing === "now" ? "Publish request queued" : "Post scheduled");
      onOpenChange(false);
      onScheduled?.((data as any)?.social_post_id);
    } catch (e: any) {
      toast.error(e?.message ?? "Unexpected error");
    } finally {
      setSubmitting(false);
    }
  };

  // ── UI ────────────────────────────────────────────────────────────────
  const stepTitle = ["Content", "Destinations", "Timing", "Review & confirm"][step - 1];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Publish or schedule — Step {step} of 4: {stepTitle}</DialogTitle>
          <DialogDescription>
            No content is sent to Meta until you confirm in Step 4.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="flex items-center justify-center py-8"><Loader2 className="h-5 w-5 animate-spin" /></div>
        ) : (
          <>
            {/* STEP 1 – Content */}
            {step === 1 && (
              <div className="space-y-4">
                {!imageReady ? (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      This caption doesn't have a completed image. Assign or generate an image for this caption before scheduling.
                    </AlertDescription>
                  </Alert>
                ) : (
                  <div className="rounded-lg overflow-hidden border border-border bg-muted/30">
                    <img src={image!.public_url ?? undefined} alt="Selected" className="w-full max-h-64 object-contain bg-background" />
                  </div>
                )}
                <div>
                  <Label htmlFor="cap">Caption</Label>
                  <Textarea id="cap" rows={8} value={captionText} onChange={(e) => setCaptionText(e.target.value)} className="mt-1 font-mono text-sm" />
                  <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                    <span>{captionLength.toLocaleString()} chars · {hashtagCount} hashtags</span>
                    <span>Instagram limits: {IG_CAPTION_MAX} chars, {IG_HASHTAG_MAX} hashtags</span>
                  </div>
                </div>
                {captionValidation.length > 0 && (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      <ul className="list-disc pl-4">
                        {captionValidation.map((e, i) => <li key={i}>{e}</li>)}
                      </ul>
                    </AlertDescription>
                  </Alert>
                )}
              </div>
            )}

            {/* STEP 2 – Destinations */}
            {step === 2 && (
              <div className="space-y-3">
                {!connection ? (
                  <Alert>
                    <SettingsIcon className="h-4 w-4" />
                    <AlertDescription className="flex items-center justify-between gap-4">
                      <span>No Meta connection for this workspace.</span>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/settings" onClick={() => onOpenChange(false)}>Connect Meta</Link>
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : !canPublishHere ? (
                  <Alert variant="destructive">
                    <AlertTriangle className="h-4 w-4" />
                    <AlertDescription>
                      You don't have permission to publish in this workspace. The team owner must enable admin publishing.
                    </AlertDescription>
                  </Alert>
                ) : eligibleAccounts.length === 0 ? (
                  <Alert>
                    <SettingsIcon className="h-4 w-4" />
                    <AlertDescription className="flex items-center justify-between gap-4">
                      <span>No active, selected Meta accounts can publish. Select accounts in Settings.</span>
                      <Button size="sm" variant="outline" asChild>
                        <Link to="/settings" onClick={() => onOpenChange(false)}>Open Settings</Link>
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <>
                    <div className="text-xs text-muted-foreground">Select at least one destination.</div>
                    {eligibleAccounts.map((a) => {
                      const checked = selectedIds.includes(a.id);
                      return (
                        <label key={a.id} className={cn(
                          "flex items-center gap-3 p-3 rounded-lg border cursor-pointer transition",
                          checked ? "border-primary bg-primary/5" : "border-border hover:bg-muted/40",
                        )}>
                          <Checkbox checked={checked} onCheckedChange={(v) => {
                            setSelectedIds((prev) => v ? Array.from(new Set([...prev, a.id])) : prev.filter((x) => x !== a.id));
                          }} />
                          {a.platform === "instagram"
                            ? <Instagram className="h-4 w-4 text-pink-500" />
                            : <Facebook className="h-4 w-4 text-blue-500" />}
                          <div className="flex-1 min-w-0">
                            <div className="text-sm font-medium truncate">{a.account_name}</div>
                            <div className="text-xs text-muted-foreground">
                              {a.platform === "instagram" ? "Instagram" : "Facebook Page"}
                              {a.username ? ` · @${a.username}` : ""}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                    {accounts.some((a) => a.status !== "active" || !a.can_publish) && (
                      <div className="text-xs text-muted-foreground pt-2">
                        Some accounts are hidden because they need reconnection or lack publish permission.
                      </div>
                    )}

                    {/* Per-target overrides */}
                    {selectedIds.length > 0 && (
                      <div className="pt-2 space-y-3">
                        <div className="text-xs font-medium text-muted-foreground">Optional per-platform caption override</div>
                        {selectedAccounts.map((a) => (
                          <div key={a.id}>
                            <Label className="text-xs">{a.account_name} ({a.platform})</Label>
                            <Textarea
                              rows={3}
                              placeholder="Leave blank to use the shared caption"
                              value={perTargetOverrides[a.id] ?? ""}
                              onChange={(e) => setPerTargetOverrides((prev) => ({ ...prev, [a.id]: e.target.value }))}
                              className="mt-1 text-sm"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {/* STEP 3 – Timing */}
            {step === 3 && (
              <div className="space-y-4">
                <RadioGroup value={timing} onValueChange={(v) => setTiming(v as any)}>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="now" id="tnow" />
                    <Label htmlFor="tnow">Publish now (queued for immediate processing)</Label>
                  </div>
                  <div className="flex items-center gap-2">
                    <RadioGroupItem value="later" id="tlater" />
                    <Label htmlFor="tlater">Schedule for later</Label>
                  </div>
                </RadioGroup>
                {timing === "later" && (
                  <div className="space-y-2">
                    <Label htmlFor="when">Date & time ({tz})</Label>
                    <Input id="when" type="datetime-local" value={localWhen} onChange={(e) => setLocalWhen(e.target.value)} />
                    {scheduledDate && (
                      <p className="text-xs text-muted-foreground">
                        Will publish at <strong>{scheduledDate.toLocaleString("en-US", { timeZone: tz })}</strong> {tz}
                        {" · "}<span className="opacity-75">UTC: {scheduledDate.toISOString()}</span>
                      </p>
                    )}
                    {timingError && (
                      <Alert variant="destructive"><AlertTriangle className="h-4 w-4" /><AlertDescription>{timingError}</AlertDescription></Alert>
                    )}
                    <Alert>
                      <Info className="h-4 w-4" />
                      <AlertDescription className="text-xs">
                        This app's own scheduler runs this — you are not limited to Meta Business Suite's window.
                        Very-far-future posts may need Meta reconnection before they can send.
                      </AlertDescription>
                    </Alert>
                  </div>
                )}
              </div>
            )}

            {/* STEP 4 – Review */}
            {step === 4 && scheduledDate && (
              <div className="space-y-3">
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground mb-1">Destinations</div>
                  <div className="flex flex-wrap gap-1.5">
                    {selectedAccounts.map((a) => (
                      <Badge key={a.id} variant="secondary" className="gap-1">
                        {a.platform === "instagram" ? <Instagram className="h-3 w-3" /> : <Facebook className="h-3 w-3" />}
                        {a.account_name}
                      </Badge>
                    ))}
                  </div>
                </div>
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground mb-1">When</div>
                  <div className="text-sm">
                    {timing === "now"
                      ? "Publish now"
                      : <>{scheduledDate.toLocaleString("en-US", { timeZone: tz })} <span className="text-muted-foreground">({tz})</span></>}
                  </div>
                </div>
                {image && (
                  <div className="rounded-lg border border-border p-3">
                    <div className="text-xs text-muted-foreground mb-2">Image</div>
                    <img src={image.public_url ?? undefined} alt="" className="max-h-40 rounded" />
                  </div>
                )}
                <div className="rounded-lg border border-border p-3">
                  <div className="text-xs text-muted-foreground mb-1">Caption (shared)</div>
                  <pre className="text-xs whitespace-pre-wrap font-sans">{captionText}</pre>
                </div>
                {Object.entries(perTargetOverrides).filter(([, v]) => v?.trim()).map(([aid, v]) => {
                  const a = selectedAccounts.find((x) => x.id === aid);
                  if (!a) return null;
                  return (
                    <div key={aid} className="rounded-lg border border-border p-3">
                      <div className="text-xs text-muted-foreground mb-1">Override for {a.account_name}</div>
                      <pre className="text-xs whitespace-pre-wrap font-sans">{v}</pre>
                    </div>
                  );
                })}
                <Alert>
                  <Sparkles className="h-4 w-4" />
                  <AlertDescription className="text-xs">
                    Media will be normalized (sRGB JPEG, ≤1024px) before publishing. Meta detects
                    AI-generated content automatically from embedded C2PA/IPTC metadata; this app
                    does not send an explicit AI-disclosure flag because Meta's Graph publishing
                    endpoints do not accept one. The AI-generated status is recorded in your
                    audit log for your own records.
                  </AlertDescription>
                </Alert>
              </div>
            )}
          </>
        )}

        <DialogFooter className="gap-2">
          {step > 1 && <Button variant="outline" onClick={() => setStep(step - 1)} disabled={submitting}>Back</Button>}
          {step < 4 && (
            <Button
              onClick={() => setStep(step + 1)}
              disabled={
                loading ||
                (step === 1 && !canProceedStep1) ||
                (step === 2 && !canProceedStep2) ||
                (step === 3 && !canProceedStep3)
              }
            >Continue</Button>
          )}
          {step === 4 && (
            <Button onClick={submit} disabled={submitting || !canProceedStep1 || !canProceedStep2 || !canProceedStep3}>
              {submitting && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              {timing === "now" ? "Confirm & publish now" : "Confirm & schedule"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
