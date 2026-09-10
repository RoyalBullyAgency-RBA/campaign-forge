import { useParams, useNavigate, useLocation } from "react-router-dom";
import { cn } from "@/lib/utils"; 
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { fetchCampaignProfilePin, setCampaignProfileVersion } from "@/lib/peopleProfilesApi";
import { getVisibleJobError, hasUnresolvedJobIssue, sanitizeIssueText } from "@/lib/jobIssues";
import { assetTypeRequiresImages, getEffectiveAssetStatus } from "@/lib/assetStatus";
import { PageHeader } from "@/components/shared/PageHeader";
import { stripMarkdown } from "@/components/previews/PlatformPreviews";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CampaignEditForm } from "@/components/campaigns/CampaignEditForm";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Progress } from "@/components/ui/progress";
import {
  ArrowLeft, Megaphone, Users, Package, Sparkles, FileText, Download,
  RefreshCw, Archive, Clock, Layers, Upload, ScrollText, Loader2,
  Trash2, Eye, X, FileImage, File, AlertTriangle, MessageSquare, Palette, Mic,
} from "lucide-react";
import { CampaignChat } from "@/components/chat/CampaignChat";
import { CustomAssetCard } from "@/components/campaigns/CustomAssetCard";
import { formatDistanceToNow, format, isValid } from "date-fns";
import { toast } from "sonner";
import { useEffect, useState, useRef } from "react";
import { INPUT_TYPES, ASSET_TYPE_LABELS, ASSET_TYPE_DESCRIPTIONS } from "@/lib/schemas/campaign";

const safeFormat = (dateStr: string | null | undefined, fmt: string) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return isValid(d) ? format(d, fmt) : "—";
};
const safeDistanceToNow = (dateStr: string | null | undefined) => {
  if (!dateStr) return "—";
  const d = new Date(dateStr);
  return isValid(d) ? formatDistanceToNow(d, { addSuffix: true }) : "—";
};

export default function CampaignDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const qc = useQueryClient();
  const [showEdit, setShowEdit] = useState(false);
  const [selectedInputType, setSelectedInputType] = useState("logo");
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [showGeneratePrompt, setShowGeneratePrompt] = useState<boolean>(
    Boolean((location.state as any)?.promptGenerate)
  );

  // Clear the promptGenerate state flag from history so it doesn't persist on refresh
  useEffect(() => {
    if ((location.state as any)?.promptGenerate) {
      window.history.replaceState({}, document.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { data: campaign, isLoading, isError, refetch } = useQuery({
    queryKey: ["campaign", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaigns")
        .select("*, avatars(id, name, industry), products(id, name, category), brand_kits(id, name, is_default)")
        .eq("id", id!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!id && !!user?.id,
    // Realtime drives invalidation; this is just a 10s safety-net while generating
    refetchInterval: (query) => {
      const status = query.state.data?.status;
      return status === "generating" || status === "queued" ? 10000 : false;
    },
  });

  const isGenerating = campaign?.status === "generating" || campaign?.status === "queued";

  // --- Content Voice (pinned People Profile version) ---
  const pinnedVersionId = (campaign as any)?.people_profile_version_id as string | null | undefined;
  const { data: profilePin, isFetched: pinFetched } = useQuery({
    queryKey: ["campaign-people-pin", id, pinnedVersionId],
    enabled: !!pinnedVersionId,
    retry: 1,
    queryFn: () => fetchCampaignProfilePin(pinnedVersionId!),
  });
  const voiceUnavailable =
    !!pinnedVersionId &&
    ((campaign as any)?.people_profile_access_status === "revoked" ||
      (pinFetched && (!profilePin || profilePin.availability !== "active")));
  const newerVersionAvailable =
    !!profilePin && profilePin.latest_version !== null && profilePin.latest_version > profilePin.version;
  const [showUseLatest, setShowUseLatest] = useState(false);

  const { data: assets = [] } = useQuery({
    queryKey: ["campaign-assets", id],
    queryFn: async () => {
      const { data } = await supabase.from("campaign_assets").select("*").eq("campaign_id", id!).order("created_at");
      return data ?? [];
    },
    enabled: !!id,
    refetchInterval: isGenerating ? 10000 : false,
  });

  const { data: activeJobs = [] } = useQuery({
    queryKey: ["campaign-active-jobs", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_jobs")
        .select("id, job_type, status, payload, created_at, last_error, locked_at")
        .eq("campaign_id", id!)
        .in("status", ["queued", "running"])
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      // Filter out stale running jobs (locked > 5 min ago — worker likely died)
      const now = Date.now();
      return (data ?? []).filter((job: any) => {
        if (job.status === "running" && job.locked_at) {
          const lockedAge = now - new Date(job.locked_at).getTime();
          if (lockedAge > 5 * 60 * 1000) return false;
        }
        return true;
      });
    },
    enabled: !!id,
    refetchInterval: 10000,
  });

  const { data: activeImageRows = [] } = useQuery({
    queryKey: ["campaign-active-images", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_asset_images")
        .select("campaign_asset_id, variation_index, status, updated_at")
        .eq("campaign_id", id!)
        .in("status", ["queued", "generating"])
        .order("updated_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      // Filter out stale image records (updated > 5 min ago — worker likely died)
      const now = Date.now();
      return (data ?? []).filter((img: any) => {
        if (img.updated_at) {
          const age = now - new Date(img.updated_at).getTime();
          if (age > 5 * 60 * 1000) return false;
        }
        return true;
      });
    },
    enabled: !!id,
    refetchInterval: 10000,
  });

  // Fetch ALL image rows for package-level status (includes completed, failed, queued, generating)
  const { data: allImageRows = [] } = useQuery({
    queryKey: ["campaign-all-images", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_asset_images")
        .select("campaign_asset_id, status")
        .eq("campaign_id", id!);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!id,
    refetchInterval: isGenerating ? 10000 : false,
  });

  // Fetch completed image thumbnails grouped by campaign_asset_id for tile previews
  const { data: thumbnailsByAsset } = useQuery({
    queryKey: ["campaign-asset-thumbnails", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_asset_images")
        .select("id, campaign_asset_id, variation_index, file_path, public_url, status")
        .eq("campaign_id", id!)
        .eq("status", "completed")
        .order("variation_index", { ascending: true });
      if (error) throw error;
      const rows = (data ?? []) as any[];
      const map = new Map<string, { url: string; file_path: string; variation_index: number }[]>();
      for (const row of rows) {
        if (!row.file_path) continue;
        let url: string | null = row.public_url ?? null;
        if (!url || !url.includes("token=")) {
          const { data: signedData } = await supabase.storage
            .from("campaign-assets")
            .createSignedUrl(row.file_path, 86400);
          if (signedData?.signedUrl) url = signedData.signedUrl;
        }
        if (!url) continue;
        const list = map.get(row.campaign_asset_id) ?? [];
        list.push({ url, file_path: row.file_path, variation_index: row.variation_index ?? 0 });
        map.set(row.campaign_asset_id, list);
      }
      return map;
    },
    enabled: !!id,
    refetchInterval: isGenerating ? 10000 : false,
  });

  const meaningfulActiveJobs = activeJobs.filter((job: any) => {
    if (job.job_type === "email_notification") return false;

    if (job.job_type === "campaign_generate_images" || job.job_type === "campaign_regenerate_image") {
      return true;
    }

    if (job.job_type === "campaign_build_zip") {
      return campaign?.latest_zip_status !== "ready";
    }

    return true;
  });

  const { data: assetIssueJobs = [] } = useQuery({
    queryKey: ["campaign-asset-issue-jobs", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_jobs")
        .select("id, job_type, status, payload, last_error, updated_at")
        .eq("campaign_id", id!)
        .in("status", ["queued", "running", "failed", "dead_letter"])
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return (data ?? []).filter(hasUnresolvedJobIssue);
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: assetIssueImages = [] } = useQuery({
    queryKey: ["campaign-asset-issue-images", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_asset_images")
        .select("campaign_asset_id, variation_index, error_message, updated_at")
        .eq("campaign_id", id!)
        .eq("status", "failed")
        .order("updated_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!id,
    refetchInterval: 5000,
  });

  const { data: inputs = [] } = useQuery({
    queryKey: ["campaign-inputs", id],
    queryFn: async () => {
      const { data } = await supabase.from("campaign_inputs").select("*").eq("campaign_id", id!).order("created_at");
      return data ?? [];
    },
    enabled: !!id,
  });

  const { data: logs = [] } = useQuery({
    queryKey: ["campaign-logs", id],
    queryFn: async () => {
      const { data } = await supabase.from("generation_logs").select("*").eq("campaign_id", id!).order("created_at", { ascending: false }).limit(50);
      return data ?? [];
    },
    enabled: !!id,
  });

  const { data: versions = [] } = useQuery({
    queryKey: ["campaign-versions", id],
    queryFn: async () => {
      const { data } = await supabase.from("campaign_asset_versions").select("*").eq("campaign_id", id!).order("created_at", { ascending: false }).limit(50);
      return data ?? [];
    },
    enabled: !!id,
  });

  const { data: customAssets = [] } = useQuery({
    queryKey: ["custom-assets", id],
    queryFn: async () => {
      const { data } = await supabase.from("custom_assets").select("*").eq("campaign_id", id!).order("created_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!id,
  });

  const updateMutation = useMutation({
    mutationFn: async (data: { name: string; objective?: string; notes?: string; brand_kit_id?: string | null }) => {
      const { error } = await supabase.from("campaigns").update({
        name: data.name,
        objective: data.objective || null,
        notes: data.notes || null,
        ...(data.brand_kit_id !== undefined ? { brand_kit_id: data.brand_kit_id } : {}),
      }).eq("id", id!);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Campaign updated"); setShowEdit(false); qc.invalidateQueries({ queryKey: ["campaign", id] }); logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: id!, action: "updated" }); },
    onError: (err: any) => toast.error(err.message),
  });


  const archiveMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("campaigns").update({ status: "archived" }).eq("id", id!);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Campaign archived"); qc.invalidateQueries({ queryKey: ["campaign", id] }); logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: id!, action: "archived" }); },
  });

  const generateMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("enqueue-campaign-generation", {
        body: { campaign_id: id },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("Generation started!");
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", id] });
      qc.invalidateQueries({ queryKey: ["campaign-logs", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-jobs", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-images", id] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to start generation"),
  });

  const useLatestVersionMutation = useMutation({
    mutationFn: async () => {
      if (!profilePin?.current_version_id) throw new Error("No newer version is available");
      await setCampaignProfileVersion(id!, profilePin.current_version_id);
    },
    onSuccess: () => {
      setShowUseLatest(false);
      toast.success("Content Voice updated to the latest imported version");
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-people-pin", id] });
    },
    onError: (err: any) => toast.error(err.message ?? "Could not update the Content Voice"),
  });

  const stopGenerationMutation = useMutation({
    mutationFn: async () => {
      // Fetch active jobs so we can split queued (cancellable) from running (must finish).
      const { data: activeJobs } = await supabase
        .from("automation_jobs")
        .select("id, job_type, status")
        .eq("campaign_id", id!)
        .in("status", ["queued", "running"]);

      const queuedJobs = (activeJobs ?? []).filter((j) => j.status === "queued");
      const runningJobs = (activeJobs ?? []).filter((j) => j.status === "running");

      // Cancel queued jobs via secure RPC (queued -> dead_letter).
      let cancelled = 0;
      for (const j of queuedJobs) {
        const { error } = await supabase.rpc("cancel_user_job", { p_job_id: j.id });
        if (!error) cancelled++;
      }

      // Mark only QUEUED images as failed. Leave generating ones alone — they'll finish or time out.
      await supabase
        .from("campaign_asset_images")
        .update({ status: "failed", error_message: "Stopped by user" })
        .eq("campaign_id", id!)
        .eq("status", "queued");

      // Do NOT mark queued/generating assets as completed — that fabricates content.
      // Leave campaign_assets in their current state; the campaign-status reconciler will reflect reality.

      // Log activity
      if (user) {
        await logActivity({
          actorUserId: user.id,
          action: "stopped_generation",
          entityType: "campaign",
          entityId: id!,
          campaignId: id!,
          metadata: { cancelled_queued: cancelled, still_running: runningJobs.length },
        });
      }

      // Set campaign back to draft so the user can decide what to do next.
      await supabase.from("campaigns").update({ status: "draft" }).eq("id", id!);

      return { cancelled, stillRunning: runningJobs.length };
    },
    onSuccess: ({ cancelled, stillRunning }) => {
      if (stillRunning > 0) {
        toast.success(
          `Cancelled ${cancelled} queued job(s). ${stillRunning} running job(s) will finish their current task.`
        );
      } else {
        toast.success(`Cancelled ${cancelled} queued job(s).`);
      }
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-jobs", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-images", id] });
      qc.invalidateQueries({ queryKey: ["campaign-asset-issue-jobs", id] });
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to stop generation"),
  });

  const regenAssetMutation = useMutation({
    mutationFn: async (assetType: string) => {
      const { data, error } = await supabase.functions.invoke("regenerate-campaign-asset", {
        body: { campaign_id: id, asset_type: assetType },
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast.success("Regeneration enqueued");
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-jobs", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-images", id] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to regenerate"),
  });

  // Upload campaign input
  const handleUploadInput = async (file: File) => {
    if (!user || !id) return;
    setUploading(true);
    try {
      const path = `${user.id}/${id}/${Date.now()}_${file.name}`;
      const { error: upErr } = await supabase.storage.from("campaign-inputs").upload(path, file);
      if (upErr) throw upErr;
      const { error: dbErr } = await supabase.from("campaign_inputs").insert([{
        campaign_id: id, user_id: user.id, input_type: selectedInputType,
        file_name: file.name, file_path: path, mime_type: file.type, size_bytes: file.size,
      }]);
      if (dbErr) throw dbErr;
      toast.success("File uploaded");
      qc.invalidateQueries({ queryKey: ["campaign-inputs", id] });
      logActivity({ actorUserId: user.id, entityType: "campaign_input", entityId: id, action: "uploaded", campaignId: id, metadata: { file_name: file.name, input_type: selectedInputType } });
    } catch (err: any) { toast.error(err.message); } finally { setUploading(false); }
  };

  const deleteInputMutation = useMutation({
    mutationFn: async (inp: any) => {
      await supabase.storage.from("campaign-inputs").remove([inp.file_path]);
      const { error } = await supabase.from("campaign_inputs").delete().eq("id", inp.id);
      if (error) throw error;
    },
    onSuccess: () => { toast.success("Input deleted"); qc.invalidateQueries({ queryKey: ["campaign-inputs", id] }); },
    onError: (err: any) => toast.error(err.message),
  });

  const buildZipMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("automation_jobs").insert([{
        user_id: user!.id, campaign_id: id, job_type: "campaign_build_zip",
        idempotency_key: `campaign_build_zip:${id}:manual:${Date.now()}`,
        status: "queued",
        payload: { campaign_id: id, version_number: campaign?.current_version_number ?? 1 },
      }]);
      if (error) throw error;
      await supabase.from("campaigns").update({ latest_zip_status: "building" }).eq("id", id!);
      try {
        await supabase.functions.invoke("kick-worker", { body: { campaign_id: id } });
      } catch (e) {
        console.warn("[buildZip] kick-worker failed (job still enqueued)", e);
      }
    },
    onSuccess: () => {
      toast.success("ZIP build enqueued");
      qc.invalidateQueries({ queryKey: ["campaign", id] });
      qc.invalidateQueries({ queryKey: ["campaign-active-jobs", id] });
      logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: id!, action: "zip_build_requested", campaignId: id! });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const handleDownloadInput = async (inp: any) => {
    const { data } = await supabase.storage.from("campaign-inputs").createSignedUrl(inp.file_path, 60 * 5);
    if (data?.signedUrl) window.open(data.signedUrl, "_blank");
    else toast.error("Could not generate download link");
    logActivity({ actorUserId: user!.id, entityType: "campaign_input", entityId: inp.id, action: "downloaded", campaignId: id! });
  };

  const handleDownloadZip = async () => {
    if (!campaign?.latest_zip_path) {
      toast.error("No ZIP file available yet. Please wait for generation to complete.");
      return;
    }
    try {
      const { data, error } = await supabase.storage.from("campaign-zips").createSignedUrl(campaign.latest_zip_path, 60 * 5);
      if (error || !data?.signedUrl) {
        toast.error("Could not generate download link");
        return;
      }
      // Use fetch + blob to download without opening a new tab
      const res = await fetch(data.signedUrl);
      if (!res.ok) throw new Error("Download failed");
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = campaign.latest_zip_path.split("/").pop() || "campaign.zip";
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      logActivity({ actorUserId: user!.id, entityType: "campaign", entityId: id!, action: "zip_downloaded", campaignId: id! });
    } catch (err: any) {
      toast.error(err.message || "Download failed");
    }
  };

  const isImageMime = (mime: string | null) => mime?.startsWith("image/");
  const assetTitleById = Object.fromEntries(assets.map((asset: any) => [asset.id, asset.title]));
  const campaignLevelIssues = assetIssueJobs
    .filter((job: any) => {
      const payload = (job.payload ?? {}) as Record<string, unknown>;
      return typeof payload.asset_id !== "string" && typeof payload.asset_type !== "string";
    })
    .map((job: any) => {
      const message = getVisibleJobError(job) ?? "Issue detected";
      const label = job.job_type === "campaign_generate_full"
        ? "Campaign generation"
        : job.job_type === "campaign_generate_images"
          ? "Campaign image generation"
          : job.job_type.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase());
      return `${label}: ${message}`;
    })
    .filter((item: string, index: number, all: string[]) => item && all.indexOf(item) === index);
  const activeWorkItems = [
    ...meaningfulActiveJobs.map((job: any) => {
      const payload = (job.payload ?? {}) as Record<string, unknown>;
      const assetId = typeof payload.asset_id === "string" ? payload.asset_id : null;
      const rawVariation = payload.variation_index;
      const variationIndex = typeof rawVariation === "number"
        ? rawVariation
        : typeof rawVariation === "string"
          ? Number(rawVariation)
          : null;

      if (job.job_type === "campaign_regenerate_image") {
        return `${assetId && assetTitleById[assetId] ? assetTitleById[assetId] : "Asset image"}${Number.isFinite(variationIndex) ? ` · Variation ${(variationIndex as number) + 1}` : ""}`;
      }
      if (job.job_type === "campaign_generate_images") return "Campaign image generation";
      if (job.job_type === "campaign_build_zip") return "ZIP export build";
      if (job.job_type === "campaign_regenerate_asset") {
        const assetType = typeof payload.asset_type === "string" ? payload.asset_type.replace(/_/g, " ") : "asset regeneration";
        return assetType.replace(/\b\w/g, (c) => c.toUpperCase());
      }
      return job.job_type.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    }),
    ...activeImageRows.map((image: any) => `${assetTitleById[image.campaign_asset_id] ?? "Asset image"} · Variation ${image.variation_index + 1}`),
  ].filter((item, index, all) => item && all.indexOf(item) === index);
  const hasActiveWork = activeWorkItems.length > 0;
  const getAssetPackageStatus = (asset: any) => getEffectiveAssetStatus(asset, allImageRows, meaningfulActiveJobs);
  const completedAssets = assets.filter((asset: any) => getAssetPackageStatus(asset) === "completed");
  const effectiveCampaignStatus = campaign?.status === "generating" && !hasActiveWork ? "completed" : (campaign?.status ?? "draft");

  useEffect(() => {
    if (!id) return;

    const channel = supabase
      .channel(`campaign-detail-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaigns", filter: `id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign", id] });
        qc.invalidateQueries({ queryKey: ["campaigns"] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_assets", filter: `campaign_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-assets", id] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_asset_images", filter: `campaign_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-active-images", id] });
        qc.invalidateQueries({ queryKey: ["campaign-all-images", id] });
        qc.invalidateQueries({ queryKey: ["campaign-asset-thumbnails", id] });
        qc.invalidateQueries({ queryKey: ["campaign-asset-issue-images", id] });
        qc.invalidateQueries({ queryKey: ["campaign-assets", id] });
        qc.invalidateQueries({ queryKey: ["campaign", id] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "automation_jobs", filter: `campaign_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-active-jobs", id] });
        qc.invalidateQueries({ queryKey: ["campaign-asset-issue-jobs", id] });
        qc.invalidateQueries({ queryKey: ["campaign", id] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "generation_logs", filter: `campaign_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-logs", id] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_asset_versions", filter: `campaign_id=eq.${id}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-versions", id] });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [id, qc]);

  useEffect(() => {
    if (!id || !campaign) return;
    if (campaign.status !== "generating" || hasActiveWork) return;
    // Only auto-complete when there are assets AND every one is completed.
    if (assets.length === 0) return;
    const allDone = assets.every((a: any) => getAssetPackageStatus(a) === "completed");
    if (!allDone) return;
    void supabase
      .from("campaigns")
      .update({ status: "completed" })
      .eq("id", id)
      .then(() => {
        qc.invalidateQueries({ queryKey: ["campaign", id] });
        qc.invalidateQueries({ queryKey: ["campaigns"] });
      });
  }, [campaign, hasActiveWork, id, qc, assets]);

  if (isLoading) return <LoadingState message="Loading campaign..." />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!campaign) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <Megaphone className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-bold text-foreground">Campaign not found</h2>
        <Button variant="outline" onClick={() => navigate("/campaigns")} className="border-border gap-2"><ArrowLeft className="h-4 w-4" /> Back</Button>
      </div>
    );
  }

  const channels = (campaign.channel_mix as string[]) ?? [];
  const avatar = campaign.avatars as any;
  const product = campaign.products as any;

  return (
    <div>
      <div className="mb-4">
        <Button variant="ghost" onClick={() => navigate("/campaigns")} className="text-muted-foreground gap-1.5 -ml-2">
          <ArrowLeft className="h-4 w-4" /> Campaigns
        </Button>
      </div>

      {voiceUnavailable && (
        <Alert variant="destructive" className="mb-6">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle>Content Voice source unavailable</AlertTitle>
          <AlertDescription>
            The People Profile pinned to this campaign can no longer be used. Generating, regenerating
            and campaign chat generation are paused. Existing assets and history stay readable.
            Reconnect People Cloner or duplicate this campaign to choose another profile.
          </AlertDescription>
        </Alert>
      )}

      {/* Auto-generate prompt banner — shown right after campaign creation */}
      {showGeneratePrompt && effectiveCampaignStatus !== "generating" && effectiveCampaignStatus !== "queued" && (
        <div className="relative mb-6 rounded-xl p-5 border border-primary/30 bg-gradient-to-r from-success/10 via-primary/10 to-info/10">
          <button
            onClick={() => setShowGeneratePrompt(false)}
            className="absolute top-3 right-3 p-1 rounded-md text-muted-foreground hover:text-foreground hover:bg-background/50 transition-colors"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
          <div className="flex flex-col sm:flex-row sm:items-center gap-4 pr-8">
            <div className="rounded-full bg-primary/15 p-3 shrink-0">
              <Sparkles className="h-6 w-6 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <h3 className="text-base font-semibold text-foreground">Your campaign is ready to generate!</h3>
              <p className="text-sm text-muted-foreground mt-1">
                Click <strong>Generate Campaign</strong> to create all your marketing assets. This typically takes 2–5 minutes.
              </p>
            </div>
            <Button
              size="lg"
              className="gradient-primary text-primary-foreground gap-2 shrink-0"
              disabled={generateMutation.isPending || voiceUnavailable}
              onClick={() => {
                generateMutation.mutate();
                setShowGeneratePrompt(false);
              }}
            >
              {generateMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Generate Campaign
            </Button>
          </div>
        </div>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-foreground">{campaign.name}</h1>
            <StatusBadge status={effectiveCampaignStatus} />
          </div>
          <p className="text-sm text-muted-foreground mt-1">Created {safeDistanceToNow(campaign.created_at)}</p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" className="border-border gap-1.5" onClick={() => setShowEdit(true)}>Edit</Button>
          {campaign.status !== "archived" && (
            <Button variant="outline" size="sm" className="border-border gap-1.5" onClick={() => archiveMutation.mutate()}>
              <Archive className="h-3.5 w-3.5" /> Archive
            </Button>
          )}
          {(effectiveCampaignStatus === "generating" || effectiveCampaignStatus === "queued") && (
            <Button variant="destructive" size="sm" className="gap-1.5"
              disabled={stopGenerationMutation.isPending}
              onClick={() => stopGenerationMutation.mutate()}>
              {stopGenerationMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <X className="h-3.5 w-3.5" />}
              Stop Generating
            </Button>
          )}
          <Button size="sm" className="gradient-primary text-primary-foreground gap-1.5"
            disabled={generateMutation.isPending || voiceUnavailable || effectiveCampaignStatus === "generating" || effectiveCampaignStatus === "queued"}
            onClick={() => generateMutation.mutate()}>
            {(generateMutation.isPending || effectiveCampaignStatus === "generating" || effectiveCampaignStatus === "queued") ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            {effectiveCampaignStatus === "generating" ? "Generating..." : effectiveCampaignStatus === "completed" ? "Regenerate All" : "Generate"}
          </Button>
        </div>
      </div>

      {/* Summary cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
        <SummaryCard icon={<Users className="h-4 w-4 text-primary" />} label="Avatar" value={avatar?.name ?? "—"} sub={avatar?.industry} onClick={() => avatar && navigate(`/avatars/${avatar.id}`)} />
        <SummaryCard icon={<Package className="h-4 w-4 text-info" />} label="Product" value={product?.name ?? "—"} sub={product?.category} onClick={() => product && navigate(`/products/${product.id}`)} />
        <SummaryCard icon={<Layers className="h-4 w-4 text-warning" />} label="Assets" value={String(assets.length + customAssets.length)} />
        <SummaryCard icon={<Clock className="h-4 w-4 text-muted-foreground" />} label="Version" value={`v${campaign.current_version_number}`} />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-6">
        <SummaryCard
          icon={<Palette className="h-4 w-4 text-primary" />}
          label="Brand Kit"
          value={(campaign as any).brand_kits?.name ?? "None"}
          sub={(campaign as any).brand_kits?.is_default ? "Default kit" : undefined}
        />
        <SummaryCard
          icon={<Mic className="h-4 w-4 text-primary" />}
          label="Content Voice"
          value={
            !pinnedVersionId
              ? "No People Profile"
              : profilePin
                ? `${profilePin.display_name} (v${profilePin.version})`
                : "Unavailable"
          }
          sub={
            !pinnedVersionId
              ? "Guides writing style only"
              : voiceUnavailable
                ? "Source unavailable"
                : newerVersionAvailable
                  ? `Newer imported version v${profilePin!.latest_version} available`
                  : "Pinned version"
          }
        />
      </div>

      {newerVersionAvailable && !voiceUnavailable && assets.length === 0 && (
        <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-primary/30 bg-primary/5 p-3">
          <p className="text-xs text-muted-foreground flex-1 min-w-[240px]">
            A newer imported version (v{profilePin!.latest_version}) of {profilePin!.display_name} exists.
            This campaign keeps v{profilePin!.version} unless you switch.
          </p>
          <Button size="sm" variant="outline" className="border-border" onClick={() => setShowUseLatest(true)}>
            Use latest version
          </Button>
        </div>
      )}

      {(effectiveCampaignStatus === "generating" || effectiveCampaignStatus === "queued") && assets.length > 0 && (() => {
        const completedCount = assets.filter((a: any) => getAssetPackageStatus(a) === "completed").length;
        const totalCount = assets.length;
        const pct = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0;
        const eta = pct < 30 ? "~3–5 minutes remaining" : pct < 70 ? "~2–3 minutes remaining" : "Almost done...";
        return (
          <div className="glass-panel rounded-xl p-4 mb-6 border border-primary/30">
            <div className="flex items-center justify-between mb-2">
              <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                <Loader2 className="h-4 w-4 text-primary animate-spin" />
                Generating assets... {completedCount} of {totalCount} complete
              </h3>
              <span className="text-xs text-muted-foreground">{eta}</span>
            </div>
            <Progress value={pct} className="h-2 mb-4" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-48 overflow-y-auto">
              {assets.map((a: any) => {
                const s = getAssetPackageStatus(a);
                return (
                  <div key={a.id} className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-md bg-background/40 border border-border/50">
                    <span className="text-xs text-foreground truncate">{a.title}</span>
                    <StatusBadge status={s} />
                  </div>
                );
              })}
            </div>
          </div>
        );
      })()}

      {effectiveCampaignStatus === "generating" && (
        <div className="glass-panel rounded-xl p-4 mb-6 border border-info/30">
          <div className="flex items-start gap-3">
            <div className="rounded-full bg-info/10 p-2">
              {hasActiveWork ? <Loader2 className="h-4 w-4 text-info animate-spin" /> : <AlertTriangle className="h-4 w-4 text-warning" />}
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-semibold text-foreground">
                {hasActiveWork ? "Still generating in the background" : "Status is being synced"}
              </h3>
              <p className="text-xs text-muted-foreground mt-1">
                {hasActiveWork
                  ? `${activeWorkItems.length} active task${activeWorkItems.length !== 1 ? "s" : ""}: ${activeWorkItems.slice(0, 3).join(", ")}${activeWorkItems.length > 3 ? ` +${activeWorkItems.length - 3} more` : ""}`
                  : "No active work was found, so this campaign will switch back to completed automatically."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Channels */}
      {channels.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mb-6">
          {channels.map((ch, i) => (
            <span key={i} className="inline-block text-xs rounded-md bg-primary/10 text-primary px-2 py-0.5">{ch}</span>
          ))}
        </div>
      )}

      {campaign.objective && (
        <div className="glass-panel rounded-xl p-4 mb-6">
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-1">Objective</h3>
          <p className="text-sm text-foreground whitespace-pre-wrap">{campaign.objective}</p>
        </div>
      )}


      {/* Tabs */}
      <Tabs defaultValue="assets" className="w-full">
        <TabsList className="bg-muted w-full justify-start overflow-x-auto">
          <TabsTrigger value="assets" className="gap-1.5"><FileText className="h-3.5 w-3.5" /> Assets ({assets.length + customAssets.length})</TabsTrigger>
          <TabsTrigger value="inputs" className="gap-1.5"><Upload className="h-3.5 w-3.5" /> Inputs ({inputs.length})</TabsTrigger>
          <TabsTrigger value="versions" className="gap-1.5"><Layers className="h-3.5 w-3.5" /> Versions ({versions.length})</TabsTrigger>
          <TabsTrigger value="logs" className="gap-1.5"><ScrollText className="h-3.5 w-3.5" /> Logs ({logs.length})</TabsTrigger>
          <TabsTrigger value="export" className="gap-1.5"><Download className="h-3.5 w-3.5" /> Export</TabsTrigger>
          <TabsTrigger value="chat" className="gap-1.5"><MessageSquare className="h-3.5 w-3.5" /> AI Chat</TabsTrigger>
        </TabsList>

        {/* Assets */}
        <TabsContent value="assets">
          {campaignLevelIssues.length > 0 && (
            <Alert variant="destructive" className="mb-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{campaignLevelIssues.length} campaign-level issue{campaignLevelIssues.length !== 1 ? "s" : ""}</AlertTitle>
              <AlertDescription className="mt-2 space-y-1">
                {campaignLevelIssues.slice(0, 3).map((issue) => (
                  <p key={issue}>{issue}</p>
                ))}
                {campaignLevelIssues.length > 3 && <p>+{campaignLevelIssues.length - 3} more</p>}
              </AlertDescription>
            </Alert>
          )}
          {assets.length === 0 ? (
            <div className="py-12 text-center">
              <FileText className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No assets yet. Click <strong>Generate</strong> to create campaign assets.</p>
            </div>
          ) : (
            <AssetSections
              assets={assets}
              campaignId={id!}
              navigate={navigate}
              regenAssetMutation={regenAssetMutation}
              assetIssueJobs={assetIssueJobs}
              assetIssueImages={assetIssueImages}
              activeImageRows={activeImageRows}
              activeJobs={meaningfulActiveJobs}
              getAssetPackageStatus={getAssetPackageStatus}
              thumbnailsByAsset={thumbnailsByAsset}
            />
          )}
          {/* Custom Assets */}
          {customAssets.length > 0 && (
            <div className="mt-6">
              <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Custom Assets (from AI Chat)</h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {customAssets.map((ca: any) => (
                  <CustomAssetCard key={ca.id} asset={ca} campaignId={id!} />
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        {/* Inputs */}
        <TabsContent value="inputs">
          {/* Upload controls */}
          <div className="flex flex-col sm:flex-row gap-2 mt-4 mb-4">
            <select value={selectedInputType} onChange={(e) => setSelectedInputType(e.target.value)}
              className="bg-card border border-border rounded-md text-xs text-foreground px-2 py-1.5">
              {INPUT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <Button variant="outline" size="sm" className="border-border gap-1.5" disabled={uploading}
              onClick={() => fileInputRef.current?.click()}>
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload File
            </Button>
            <input ref={fileInputRef} type="file" className="hidden"
              onChange={(e) => { const f = e.target.files?.[0]; if (f) handleUploadInput(f); e.target.value = ""; }} />
          </div>

          {inputs.length === 0 ? (
            <div className="py-8 text-center">
              <Upload className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No input files yet. Upload logos, images, or brand guidelines.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {inputs.map((inp: any) => (
                <div key={inp.id} className="flex items-center justify-between glass-panel rounded-lg p-3 group">
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="rounded-lg bg-muted p-2 shrink-0">
                      {isImageMime(inp.mime_type) ? <FileImage className="h-4 w-4 text-info" /> : <File className="h-4 w-4 text-muted-foreground" />}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-foreground truncate">{inp.file_name}</p>
                      <p className="text-xs text-muted-foreground">
                        {INPUT_TYPES.find(t => t.value === inp.input_type)?.label ?? inp.input_type}
                        {inp.size_bytes ? ` · ${(inp.size_bytes / 1024).toFixed(0)} KB` : ""}
                        {inp.mime_type ? ` · ${inp.mime_type}` : ""}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                    {isImageMime(inp.mime_type) && (
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => handleDownloadInput(inp)}>
                        <Eye className="h-3.5 w-3.5" />
                      </Button>
                    )}
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground" onClick={() => handleDownloadInput(inp)}>
                      <Download className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => deleteInputMutation.mutate(inp)}>
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Versions */}
        <TabsContent value="versions">
          {versions.length === 0 ? (
            <div className="py-12 text-center">
              <Layers className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No version history yet.</p>
            </div>
          ) : (
            <div className="space-y-2 mt-4">
              {versions.map((v: any) => (
                <div key={v.id} className="flex items-center justify-between glass-panel rounded-lg p-3">
                  <div>
                    <p className="text-sm font-medium text-foreground">Version {v.version_number}</p>
                    <p className="text-xs text-muted-foreground">{safeFormat(v.created_at, "MMM d, yyyy HH:mm")}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Logs */}
        <TabsContent value="logs">
          <div className="flex items-center justify-between mt-4 mb-2">
            <h4 className="text-sm font-medium text-foreground">Generation Logs</h4>
            {logs.length > 0 && (
              <Button variant="ghost" size="sm" className="h-7 text-xs text-muted-foreground gap-1"
                onClick={async () => {
                  const { error } = await supabase.from("generation_logs").delete().eq("campaign_id", id!);
                  if (error) toast.error(error.message);
                  else { toast.success("Logs cleared"); qc.invalidateQueries({ queryKey: ["campaign-logs", id] }); }
                }}>
                <Trash2 className="h-3 w-3" /> Clear All
              </Button>
            )}
          </div>
          {logs.length === 0 ? (
            <div className="py-12 text-center">
              <ScrollText className="h-8 w-8 text-muted-foreground mx-auto mb-3" />
              <p className="text-sm text-muted-foreground">No generation logs yet.</p>
            </div>
          ) : (
            <div className="space-y-1 font-mono text-xs max-h-[400px] overflow-y-auto">
              {logs.map((log: any) => (
                <div key={log.id} className={`px-3 py-1.5 rounded ${log.level === "error" ? "bg-destructive/10 text-destructive" : log.level === "warn" ? "bg-warning/10 text-warning" : "bg-muted text-muted-foreground"}`}>
                  <span className="text-[10px] opacity-70">{safeFormat(log.created_at, "HH:mm:ss")}</span>{" "}
                  <span className="font-semibold">[{log.event_type}]</span> {sanitizeIssueText(log.message) ?? log.message}
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* Export */}
        <TabsContent value="export">
          <div className="space-y-4 mt-4">
            {/* Current ZIP status */}
            <div className="glass-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-primary/10 p-2.5">
                    <Download className="h-5 w-5 text-primary" />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-foreground">Campaign Export</h3>
                    <p className="text-xs text-muted-foreground">Full asset bundle as ZIP</p>
                  </div>
                </div>
                <StatusBadge status={campaign.latest_zip_status} />
              </div>

              <div className="flex flex-wrap gap-2">
                {campaign.latest_zip_status === "ready" && campaign.latest_zip_path && (
                  <Button className="gradient-primary text-primary-foreground gap-2" onClick={handleDownloadZip}>
                    <Download className="h-4 w-4" /> Download ZIP
                  </Button>
                )}
                {campaign.latest_zip_status === "building" && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Loader2 className="h-4 w-4 animate-spin text-primary" /> Building ZIP...
                  </div>
                )}
                {(campaign.latest_zip_status === "failed" || campaign.latest_zip_status === "not_ready") && (
                  <Button variant="outline" className="border-border gap-2" onClick={() => buildZipMutation.mutate()}
                    disabled={buildZipMutation.isPending || completedAssets.length === 0}>
                    {buildZipMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
                    {campaign.latest_zip_status === "failed" ? "Retry Build" : "Build ZIP"}
                  </Button>
                )}
                {campaign.latest_zip_status === "ready" && (
                  <Button variant="outline" className="border-border gap-2" onClick={() => buildZipMutation.mutate()}
                    disabled={buildZipMutation.isPending}>
                    <RefreshCw className="h-4 w-4" /> Rebuild
                  </Button>
                )}
              </div>

              {completedAssets.length === 0 && (
                <p className="text-xs text-muted-foreground">Generate assets first before building a ZIP export.</p>
              )}
            </div>

            {/* ZIP contents preview */}
            {campaign.latest_zip_status === "ready" && (
              <div className="glass-panel rounded-xl p-5 space-y-3">
                <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">ZIP Contents</h4>
                <div className="space-y-1 text-xs">
                  <p className="text-foreground">📄 campaign-summary.json</p>
                  <p className="text-foreground">📄 manifest.json</p>
                  {completedAssets.map((a: any) => (
                    <p key={a.id} className="text-foreground">📁 assets/{a.asset_type}/{a.title.replace(/\s/g, '_').toLowerCase()}_v{a.version_number}.{a.asset_type === "metadata" ? "json" : "md"}</p>
                  ))}
                  {inputs.length > 0 && inputs.map((inp: any) => (
                    <p key={inp.id} className="text-foreground">📁 inputs/{inp.input_type}/{inp.file_name}</p>
                  ))}
                </div>
              </div>
            )}

            {/* Export history from logs */}
            {(() => {
              const exportLogs = logs.filter((l: any) => l.event_type === "zip_ready" || l.event_type === "zip_building");
              if (exportLogs.length === 0) return null;
              return (
                <div className="glass-panel rounded-xl p-5 space-y-3">
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Export History</h4>
                  <div className="space-y-1.5">
                    {exportLogs.map((log: any) => (
                      <div key={log.id} className="flex items-center justify-between text-xs">
                        <span className="text-foreground">{sanitizeIssueText(log.message) ?? log.message}</span>
                        <span className="text-muted-foreground shrink-0 ml-3">{safeFormat(log.created_at, "MMM d HH:mm")}</span>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })()}
          </div>
        </TabsContent>
        {/* AI Chat */}
        <TabsContent value="chat">
          {voiceUnavailable && (
            <Alert variant="destructive" className="mb-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>Generation paused</AlertTitle>
              <AlertDescription>
                The pinned People Profile is unavailable, so new chat generations are blocked. Past
                conversations remain readable.
              </AlertDescription>
            </Alert>
          )}
          <CampaignChat
            campaignId={id!}
            campaignAvatarId={campaign.avatar_id}
            campaignProductId={campaign.product_id}
          />
        </TabsContent>
      </Tabs>

      {/* Use latest Content Voice version */}
      <Dialog open={showUseLatest} onOpenChange={setShowUseLatest}>
        <DialogContent className="bg-background border-border max-w-md">
          <DialogHeader><DialogTitle className="text-foreground">Use the latest version?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">
            This campaign will be repinned to v{profilePin?.latest_version} of {profilePin?.display_name}.
            It is only possible while no assets have been generated, and it does not change completed
            campaign history.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <Button variant="outline" className="border-border" onClick={() => setShowUseLatest(false)}>Cancel</Button>
            <Button disabled={useLatestVersionMutation.isPending} onClick={() => useLatestVersionMutation.mutate()}>
              {useLatestVersionMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1.5" /> : null}
              Confirm
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Edit dialog */}
      <Dialog open={showEdit} onOpenChange={setShowEdit}>
        <DialogContent className="bg-background border-border max-w-lg">
          <DialogHeader><DialogTitle className="text-foreground">Edit Campaign</DialogTitle></DialogHeader>
          <CampaignEditForm initialData={campaign} onSubmit={async (d) => { await updateMutation.mutateAsync({ name: d.name!, objective: d.objective, notes: d.notes, brand_kit_id: d.brand_kit_id }); }} onCancel={() => setShowEdit(false)} isSubmitting={updateMutation.isPending} />
        </DialogContent>
      </Dialog>

    </div>
  );
}

function SummaryCard({ icon, label, value, sub, onClick }: { icon: React.ReactNode; label: string; value: string; sub?: string | null; onClick?: () => void }) {
  return (
    <div onClick={onClick} className={`glass-panel rounded-xl p-3 space-y-1 ${onClick ? "cursor-pointer hover:border-primary/30 transition-all" : ""}`}>
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[10px] text-muted-foreground uppercase tracking-wider">{label}</span>
      </div>
      <p className="text-sm font-semibold text-foreground truncate">{value}</p>
      {sub && <p className="text-xs text-muted-foreground truncate">{sub}</p>}
    </div>
  );
}

/** Extract a human-readable preview snippet from an asset, avoiding raw JSON */
function getAssetPreviewText(asset: any): string {
  // Try structured data first
  const structured = (asset.content as any)?.structured;
  if (structured && typeof structured === 'object') {
    // Pick a meaningful field based on asset type
    const candidates = [
      structured.campaign_name, structured.objective, structured.title,
      structured.meta_title, structured.meta_description,
      structured.headline, structured.subject_line, structured.hook,
      structured.opening_hook, structured.intro,
    ];
    for (const c of candidates) {
      if (typeof c === 'string' && c.trim()) return c.trim();
    }
    // Try first item in arrays
    for (const key of Object.keys(structured)) {
      const val = structured[key];
      if (Array.isArray(val) && val.length > 0) {
        const first = val[0];
        if (typeof first === 'string') return first;
        if (typeof first === 'object') {
          const sub = first.name || first.title || first.headline || first.subject_line || first.angle || first.label;
          if (typeof sub === 'string' && sub.trim()) return sub.trim();
        }
      }
    }
  }
  // Fallback: if text_content looks like JSON, try to extract something
  const text = asset.text_content ?? '';
  if (text.trim().startsWith('{') || text.trim().startsWith('"asset_type"')) {
    try {
      const parsed = JSON.parse(text);
      const fallback = parsed.campaign_name || parsed.objective || parsed.title || parsed.meta_title;
      if (typeof fallback === 'string') return fallback;
    } catch { /* ignore */ }
    return asset.title || asset.asset_type.replace(/_/g, ' ');
  }
  return stripMarkdown(text);
}

const GENERAL_ASSET_TYPES = ['campaign_brief', 'landing_page_copy', 'image_prompts', 'offer_variations', 'cta_variations', 'metadata'];

type AssetThumbnail = { url: string; file_path: string; variation_index: number };

function AssetSections({
  assets,
  campaignId,
  navigate,
  regenAssetMutation,
  assetIssueJobs,
  assetIssueImages,
  activeImageRows,
  activeJobs,
  getAssetPackageStatus,
  thumbnailsByAsset,
}: {
  assets: any[];
  campaignId: string;
  navigate: any;
  regenAssetMutation: any;
  assetIssueJobs: any[];
  assetIssueImages: any[];
  activeImageRows: any[];
  activeJobs: any[];
  getAssetPackageStatus: (asset: any) => string;
  thumbnailsByAsset?: Map<string, AssetThumbnail[]>;
}) {
  const generalAssets = assets.filter((a: any) => GENERAL_ASSET_TYPES.includes(a.asset_type));
  const generatedAssets = assets.filter((a: any) => !GENERAL_ASSET_TYPES.includes(a.asset_type));

  // Build per-asset active work descriptions
  const assetActiveWork = new Map<string, string[]>();
  for (const img of activeImageRows) {
    const items = assetActiveWork.get(img.campaign_asset_id) ?? [];
    items.push(`Image variation ${(img.variation_index ?? 0) + 1} ${img.status === "generating" ? "generating" : "queued"}`);
    assetActiveWork.set(img.campaign_asset_id, items);
  }
  for (const job of activeJobs) {
    const payload = (job.payload ?? {}) as Record<string, unknown>;
    if (typeof payload.asset_id === "string") {
      const items = assetActiveWork.get(payload.asset_id) ?? [];
      items.push(job.job_type.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()));
      assetActiveWork.set(payload.asset_id, items);
    } else if (typeof payload.asset_type === "string") {
      assets.filter((a: any) => a.asset_type === payload.asset_type).forEach((a: any) => {
        const items = assetActiveWork.get(a.id) ?? [];
        items.push(job.job_type.replace(/_/g, " ").replace(/\b\w/g, (c: string) => c.toUpperCase()));
        assetActiveWork.set(a.id, items);
      });
    }
    if (job.job_type === "campaign_generate_images") {
      const label = activeImageRows.length > 0 ? `Generating images (${activeImageRows.length} pending)` : "Image generation queued";
      assets
        .filter((asset: any) => {
          if (!assetTypeRequiresImages(asset.asset_type)) return false;
          const assetStatus = getAssetPackageStatus(asset);
          return assetStatus === "generating" || assetStatus === "queued";
        })
        .forEach((asset: any) => {
          const items = assetActiveWork.get(asset.id) ?? [];
          if (!items.includes(label)) {
            items.push(label);
            assetActiveWork.set(asset.id, items);
          }
        });
    }
  }

  const assetIssuesById = new Map<string, string[]>();

  for (const imageIssue of assetIssueImages) {
    const issues = assetIssuesById.get(imageIssue.campaign_asset_id) ?? [];
    const visibleImageError = sanitizeIssueText(imageIssue.error_message);
    issues.push(`Image variation ${(imageIssue.variation_index ?? 0) + 1} failed${visibleImageError ? `: ${visibleImageError}` : ""}`);
    assetIssuesById.set(imageIssue.campaign_asset_id, issues);
  }

  for (const job of assetIssueJobs) {
    const payload = (job.payload ?? {}) as Record<string, unknown>;
    const message = getVisibleJobError(job) ?? "Issue detected";

    const pushIssue = (assetId: string, issue: string) => {
      const issues = assetIssuesById.get(assetId) ?? [];
      issues.push(issue);
      assetIssuesById.set(assetId, issues);
    };

    // Only map issues to specific assets if the job targets a single asset
    if (typeof payload.asset_id === "string") {
      pushIssue(payload.asset_id, message);
      continue;
    }

    if (typeof payload.asset_type === "string") {
      assets
        .filter((asset: any) => asset.asset_type === payload.asset_type)
        .forEach((asset: any) => pushIssue(asset.id, message));
      continue;
    }

    // Skip bulk orchestration jobs (campaign_generate_full, campaign_generate_images)
    // — they have asset_types arrays but are parent jobs, not asset-specific errors
  }

  return (
    <div className="space-y-6 mt-4">
      {generalAssets.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">General Assets</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {generalAssets.map((a: any) => (
                <AssetCard
                  key={a.id}
                  asset={a}
                  campaignId={campaignId}
                  navigate={navigate}
                  regenAssetMutation={regenAssetMutation}
                  issues={assetIssuesById.get(a.id) ?? []}
                  activeWork={assetActiveWork.get(a.id) ?? []}
                  effectiveStatus={getAssetPackageStatus(a)}
                  thumbnails={thumbnailsByAsset?.get(a.id) ?? []}
                />
            ))}
          </div>
        </div>
      )}
      {generatedAssets.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Generated Assets</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {generatedAssets.map((a: any) => (
                <AssetCard
                  key={a.id}
                  asset={a}
                  campaignId={campaignId}
                  navigate={navigate}
                  regenAssetMutation={regenAssetMutation}
                  issues={assetIssuesById.get(a.id) ?? []}
                  activeWork={assetActiveWork.get(a.id) ?? []}
                  effectiveStatus={getAssetPackageStatus(a)}
                  thumbnails={thumbnailsByAsset?.get(a.id) ?? []}
                />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function AssetCard({
  asset: a,
  campaignId,
  navigate,
  regenAssetMutation,
  issues,
  activeWork,
  effectiveStatus,
  thumbnails = [],
}: {
  asset: any;
  campaignId: string;
  navigate: any;
  regenAssetMutation: any;
  issues: string[];
  activeWork: string[];
  effectiveStatus: string;
  thumbnails?: AssetThumbnail[];
}) {
  const visibleIssues = Array.from(new Set(issues)).slice(0, 2);
  const isWorking = effectiveStatus === "generating" || effectiveStatus === "queued";
  const showActiveWork = activeWork.length > 0 && isWorking;
  const supportsImages = assetTypeRequiresImages(a.asset_type);
  const hasThumbs = thumbnails.length > 0;
  const visibleThumbs = thumbnails.slice(0, 3);
  const extraThumbCount = Math.max(0, thumbnails.length - 3);
  const showThumbPlaceholder = supportsImages && !hasThumbs && isWorking;

  return (
    <div
      className={cn(
        "glass-panel rounded-xl p-4 space-y-2 cursor-pointer hover:border-primary/30 transition-all",
        isWorking && "border-info/30"
      )}
      onClick={() => navigate(`/campaigns/${campaignId}/assets/${a.id}`)}
    >
      <div className="flex items-center justify-between">
        <h4 className="text-sm font-medium text-foreground truncate">{ASSET_TYPE_LABELS[a.asset_type] ?? a.title}</h4>
        <StatusBadge status={effectiveStatus} />
      </div>
      {ASSET_TYPE_DESCRIPTIONS[a.asset_type] && (
        <p className="text-xs text-muted-foreground line-clamp-1">{ASSET_TYPE_DESCRIPTIONS[a.asset_type]}</p>
      )}
      <p className="text-xs text-muted-foreground/80">v{a.version_number}</p>
      {hasThumbs && (
        <div className="flex flex-wrap gap-2 pt-0.5">
          {visibleThumbs.map((thumb) => (
            <img
              key={`${thumb.file_path}-${thumb.variation_index}`}
              src={thumb.url}
              alt={`${a.title} variation ${thumb.variation_index + 1}`}
              className="h-16 w-16 rounded-lg border border-border object-cover bg-muted"
              loading="lazy"
              onError={async (e) => {
                const target = e.target as HTMLImageElement;
                if (target.dataset.refreshed === "1") return;
                target.dataset.refreshed = "1";
                const { data } = await supabase.storage
                  .from("campaign-assets")
                  .createSignedUrl(thumb.file_path, 86400);
                if (data?.signedUrl) target.src = data.signedUrl;
              }}
            />
          ))}
          {extraThumbCount > 0 && (
            <div className="h-16 w-16 rounded-lg border border-border bg-muted/60 flex items-center justify-center text-xs text-muted-foreground">
              +{extraThumbCount}
            </div>
          )}
        </div>
      )}
      {showThumbPlaceholder && (
        <div className="flex gap-2 pt-0.5">
          {[0, 1].map((i) => (
            <div
              key={i}
              className="h-16 w-16 rounded-lg border border-border bg-muted/40 flex items-center justify-center"
            >
              {i === 0 && <Loader2 className="h-4 w-4 text-muted-foreground animate-spin" />}
            </div>
          ))}
        </div>
      )}
      {showActiveWork && (
        <div className="rounded-lg border border-info/30 bg-info/10 px-3 py-2 flex items-center gap-2">
          <Loader2 className="h-3.5 w-3.5 text-info animate-spin flex-shrink-0" />
          <p className="text-xs text-info">
            {activeWork.slice(0, 2).join(", ")}{activeWork.length > 2 ? ` +${activeWork.length - 2} more` : ""}
          </p>
        </div>
      )}
      {a.text_content && !isWorking && <p className="text-xs text-foreground/70 line-clamp-2 whitespace-pre-wrap">{getAssetPreviewText(a)}</p>}
      {visibleIssues.length > 0 && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2">
          <div className="flex items-center gap-1.5 text-xs font-medium text-destructive">
            <AlertTriangle className="h-3.5 w-3.5" />
            {issues.length} issue{issues.length !== 1 ? "s" : ""}
          </div>
          <div className="mt-1 space-y-1">
            {visibleIssues.map((issue) => (
              <p key={issue} className="text-xs text-destructive/90 line-clamp-2">
                {issue}
              </p>
            ))}
            {issues.length > visibleIssues.length && (
              <p className="text-xs text-destructive/80">+{issues.length - visibleIssues.length} more</p>
            )}
          </div>
        </div>
      )}
      <div className="flex gap-2 pt-1">
        <Button variant="outline" size="sm" className="border-border text-xs h-7 gap-1"
          onClick={(e) => { e.stopPropagation(); regenAssetMutation.mutate(a.asset_type); }}
          disabled={regenAssetMutation.isPending || isWorking}>
          <RefreshCw className="h-3 w-3" /> Regen
        </Button>
        <Button variant="ghost" size="sm" className="text-xs h-7 gap-1 text-primary"
          onClick={(e) => { e.stopPropagation(); navigate(`/campaigns/${campaignId}/assets/${a.id}`); }}>
          <FileText className="h-3 w-3" /> Open
        </Button>
      </div>
    </div>
  );
}

function groupAssetsByType(assets: any[]): Record<string, any[]> {
  const groups: Record<string, any[]> = {};
  for (const a of assets) {
    const type = a.asset_type as string;
    if (!groups[type]) groups[type] = [];
    groups[type].push(a);
  }
  return groups;
}
