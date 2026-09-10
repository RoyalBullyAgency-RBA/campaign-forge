import { useState, useEffect } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { cn } from "@/lib/utils";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { logActivity } from "@/lib/activity";
import { assetTypeRequiresImages, getEffectiveAssetStatus } from "@/lib/assetStatus";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import { RegenerateDialog } from "@/components/campaigns/RegenerateDialog";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { CopyButton } from "@/components/shared/CopyButton";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { PlatformPreviewPanel, AssetImage } from "@/components/previews/PlatformPreviews";
import { ImageOverlayEditor } from "@/components/images/ImageOverlayEditor";
import {
  ArrowLeft, RefreshCw, Save, History, RotateCcw, FileText,
  Image as ImageIcon, Loader2, Clock, Layers, ChevronDown, ChevronUp, Eye, Pencil,
  Send, MessageSquare, Sparkles, Wand2, CalendarClock,
} from "lucide-react";
import { ScheduleSocialDialog } from "@/components/social/ScheduleSocialDialog";

import { formatDistanceToNow, format } from "date-fns";
import { toast } from "sonner";

const TEXT_EDITABLE = [
  "campaign_brief", "ad_copy", "social_captions", "email_copy",
  "landing_page_copy", "image_prompts", "video_script",
  "offer_variations", "cta_variations", "metadata", "banner_graphics", "blog_post",
];

function getTextStats(text: string | null) {
  if (!text) return { words: 0, chars: 0 };
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  const chars = text.length;
  return { words, chars };
}

export default function CampaignAssetDetailPage() {
  const { id: campaignId, assetId } = useParams<{ id: string; assetId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();
  const qc = useQueryClient();

  const [editedContent, setEditedContent] = useState<string | null>(null);
  const [showVersions, setShowVersions] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [regenDialogOpen, setRegenDialogOpen] = useState(false);
  const [regenImageDialogOpen, setRegenImageDialogOpen] = useState(false);
  const [pendingImageVariation, setPendingImageVariation] = useState<number>(0);
  const [confirmRegenAllOpen, setConfirmRegenAllOpen] = useState(false);
  const [regenAllPending, setRegenAllPending] = useState(false);
  const [socialPostIndex, setSocialPostIndex] = useState<number>(0);
  const [socialImageTab, setSocialImageTab] = useState<"this" | "library">("this");
  const [editorImage, setEditorImage] = useState<AssetImage | null>(null);
  const [scheduleDialogOpen, setScheduleDialogOpen] = useState(false);


  // Load asset
  const { data: asset, isLoading, isError, refetch } = useQuery({
    queryKey: ["campaign-asset", assetId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("campaign_assets")
        .select("*")
        .eq("id", assetId!)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!assetId,
  });

  // Load campaign info
  const { data: campaign } = useQuery({
    queryKey: ["campaign", campaignId],
    queryFn: async () => {
      const { data } = await supabase.from("campaigns").select("name, current_version_number, user_id").eq("id", campaignId!).single();
      return data;
    },
    enabled: !!campaignId,
  });

  // Load version history
  const { data: versions = [] } = useQuery({
    queryKey: ["asset-versions", assetId],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaign_asset_versions")
        .select("*")
        .eq("campaign_asset_id", assetId!)
        .order("version_number", { ascending: false });
      return data ?? [];
    },
    enabled: !!assetId,
  });

  // Load asset images
  const { data: assetImages = [] } = useQuery({
    queryKey: ["asset-images", assetId],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaign_asset_images")
        .select("*")
        .eq("campaign_asset_id", assetId!)
        .order("variation_index", { ascending: true });
      const images = (data ?? []) as AssetImage[];
      // Generate signed URLs for completed images with file_path
      for (const img of images) {
        if (img.status === "completed" && img.file_path && !img.public_url?.includes("token=")) {
          const { data: signedData } = await supabase.storage
            .from("campaign-assets")
            .createSignedUrl(img.file_path, 86400);
          if (signedData?.signedUrl) {
            img.public_url = signedData.signedUrl;
          }
        }
      }
      return images;
    },
    enabled: !!assetId,
    refetchInterval: (query) => {
      const imgs = query.state.data as AssetImage[] | undefined;
      return imgs?.some(i => i.status === "generating" || i.status === "queued") ? 3000 : false;
    },
  });

  // Library: all completed images across the campaign (used for the social image picker)
  const isSocialAsset = asset?.asset_type === "social_captions";
  const { data: campaignImagesLibrary = [] } = useQuery({
    queryKey: ["campaign-images-library", campaignId],
    queryFn: async () => {
      const { data } = await supabase
        .from("campaign_asset_images")
        .select("*")
        .eq("campaign_id", campaignId!)
        .eq("status", "completed")
        .order("created_at", { ascending: false });
      const images = (data ?? []) as AssetImage[];
      for (const img of images) {
        if (img.file_path && !img.public_url?.includes("token=")) {
          const { data: signedData } = await supabase.storage
            .from("campaign-assets")
            .createSignedUrl(img.file_path, 86400);
          if (signedData?.signedUrl) img.public_url = signedData.signedUrl;
        }
      }
      return images;
    },
    enabled: !!campaignId && !!asset && isSocialAsset,
  });

  const { data: activeImageJobs = [] } = useQuery({
    queryKey: ["asset-image-jobs", campaignId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("automation_jobs")
        .select("job_type, status, payload")
        .eq("campaign_id", campaignId!)
        .in("status", ["queued", "running"])
        .in("job_type", ["campaign_generate_images", "campaign_regenerate_image"]);
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!campaignId && !!asset && assetTypeRequiresImages(asset.asset_type),
    refetchInterval: 3000,
  });

  const effectiveAssetStatus = asset
    ? getEffectiveAssetStatus(asset, assetImages, activeImageJobs)
    : "draft";

  useEffect(() => {
    if (!campaignId || !assetId) return;

    const channel = supabase
      .channel(`campaign-asset-${assetId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_assets", filter: `id=eq.${assetId}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
        qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
        qc.invalidateQueries({ queryKey: ["campaign-images-library", campaignId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_asset_images", filter: `campaign_asset_id=eq.${assetId}` }, () => {
        qc.invalidateQueries({ queryKey: ["asset-images", assetId] });
        qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
        qc.invalidateQueries({ queryKey: ["campaign", campaignId] });
        qc.invalidateQueries({ queryKey: ["campaign-images-library", campaignId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_asset_images", filter: `campaign_id=eq.${campaignId}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-images-library", campaignId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "campaign_asset_versions", filter: `campaign_asset_id=eq.${assetId}` }, () => {
        qc.invalidateQueries({ queryKey: ["asset-versions", assetId] });
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "automation_jobs", filter: `campaign_id=eq.${campaignId}` }, () => {
        qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
        qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
        qc.invalidateQueries({ queryKey: ["campaign", campaignId] });
        qc.invalidateQueries({ queryKey: ["asset-image-jobs", campaignId] });
      })
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [assetId, campaignId, qc]);

  // Keep editor/preview content in sync when a new regenerated version arrives.
  useEffect(() => {
    if (!asset) return;
    setEditedContent(asset.text_content ?? null);
    setIsDirty(false);
  }, [asset?.id, asset?.version_number, asset?.updated_at]);

  const isTextEditable = asset ? TEXT_EDITABLE.includes(asset.asset_type) : false;
  // isFileAsset removed (was unused)

  // Save mutation — creates new version
  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!asset || !user || editedContent === null) return;

      const newVersionNumber = asset.version_number + 1;

      // Create version row from current state (before overwrite)
      const { error: versionError } = await supabase.from("campaign_asset_versions").insert([{
        campaign_id: campaignId!,
        campaign_asset_id: asset.id,
        version_number: asset.version_number,
        content: asset.content as any,
        text_content: asset.text_content,
        created_by: user.id,
      }]);
      if (versionError) throw versionError;

      // Update the asset
      const { error } = await supabase.from("campaign_assets").update({
        text_content: editedContent,
        content: { ...(asset.content as any), manually_edited: true },
        version_number: newVersionNumber,
      }).eq("id", asset.id);

      if (error) throw error;

      await logActivity({
        actorUserId: user.id,
        entityType: "campaign_asset",
        entityId: asset.id,
        action: "edited",
        campaignId: campaignId!,
        metadata: { asset_type: asset.asset_type, new_version: newVersionNumber },
      });
    },
    onSuccess: () => {
      toast.success("Saved as new version");
      setIsDirty(false);
      qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
      qc.invalidateQueries({ queryKey: ["asset-versions", assetId] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Restore version mutation
  const restoreMutation = useMutation({
    mutationFn: async (version: any) => {
      if (!asset || !user) return;

      // Save current state as version first
      await supabase.from("campaign_asset_versions").insert([{
        campaign_id: campaignId!,
        campaign_asset_id: asset.id,
        version_number: asset.version_number,
        content: asset.content as any,
        text_content: asset.text_content,
        created_by: user.id,
      }]);

      const restoredVersion = asset.version_number + 1;

      const { error } = await supabase.from("campaign_assets").update({
        text_content: version.text_content,
        content: { ...(version.content as any), restored_from: version.version_number },
        version_number: restoredVersion,
      }).eq("id", asset.id);

      if (error) throw error;

      await logActivity({
        actorUserId: user.id,
        entityType: "campaign_asset",
        entityId: asset.id,
        action: "restored",
        campaignId: campaignId!,
        metadata: { asset_type: asset.asset_type, restored_from_version: version.version_number, new_version: restoredVersion },
      });
    },
    onSuccess: () => {
      toast.success("Version restored");
      setEditedContent(null); // reset to reload
      qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
      qc.invalidateQueries({ queryKey: ["asset-versions", assetId] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Regenerate single asset
  const regenMutation = useMutation({
    mutationFn: async (userInstructions?: string) => {
      const { error } = await supabase.functions.invoke("regenerate-campaign-asset", {
        body: { campaign_id: campaignId, asset_type: asset!.asset_type, user_instructions: userInstructions || null },
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Regeneration enqueued");
      setRegenDialogOpen(false);
      setEditedContent(null);
      setIsDirty(false);
      qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Regenerate image for a specific variation
  const regenImageMutation = useMutation({
    mutationFn: async ({ variationIndex, userInstructions }: { variationIndex: number; userInstructions?: string }) => {
      if (!asset || !user) return;
      const idempotencyKey = `campaign_regenerate_image:${campaignId}:${asset.id}:v${variationIndex}:${Date.now()}`;

      const [{ error: campaignError }, { error: jobError }] = await Promise.all([
        supabase.from("campaigns").update({ status: "generating" }).eq("id", campaignId!),
        supabase.from("automation_jobs").insert([{
          user_id: user.id,
          campaign_id: campaignId!,
          job_type: "campaign_regenerate_image",
          idempotency_key: idempotencyKey,
          status: "queued",
          payload: {
            campaign_id: campaignId,
            asset_id: asset.id,
            variation_index: variationIndex,
            user_instructions: userInstructions || null,
          },
        }]),
      ]);

      if (campaignError) throw campaignError;
      if (jobError) throw jobError;

      try {
        await supabase.functions.invoke("kick-worker", { body: { campaign_id: campaignId } });
      } catch (e) {
        console.warn("[regenImage] kick-worker failed (job still enqueued)", e);
      }
    },
    onSuccess: () => {
      toast.success("Image regeneration enqueued");
      setRegenImageDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["asset-images", assetId] });
      qc.invalidateQueries({ queryKey: ["asset-image-jobs", campaignId] });
      qc.invalidateQueries({ queryKey: ["campaign", campaignId] });
      qc.invalidateQueries({ queryKey: ["campaigns"] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  // Assign a library image to a specific social post index. Persists in content.image_associations.
  // Does NOT bump version_number — this is not a text edit.
  const assignImageMutation = useMutation({
    mutationFn: async ({ postIndex, imageId }: { postIndex: number; imageId: string | null }) => {
      if (!asset) return;
      const currentContent = (asset.content as any) ?? {};
      const currentAssociations = { ...((currentContent.image_associations ?? {}) as Record<string, string>) };
      if (imageId === null) {
        delete currentAssociations[String(postIndex)];
      } else {
        currentAssociations[String(postIndex)] = imageId;
      }
      const nextContent = {
        ...currentContent,
        image_associations: currentAssociations,
      };
      const { error } = await supabase
        .from("campaign_assets")
        .update({ content: nextContent })
        .eq("id", asset.id);
      if (error) throw error;
    },
    onSuccess: (_d, vars) => {
      if (vars.imageId !== null) toast.success("Image updated for this post");
      qc.invalidateQueries({ queryKey: ["campaign-asset", assetId] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
    },
    onError: (err: any) => toast.error(err.message ?? "Failed to update image"),
  });

  if (isLoading) return <LoadingState message="Loading asset..." />;
  if (isError) return <ErrorState onRetry={refetch} />;
  if (!asset) {
    return (
      <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
        <FileText className="h-12 w-12 text-muted-foreground" />
        <h2 className="text-xl font-bold text-foreground">Asset not found</h2>
        <Button variant="outline" onClick={() => navigate(`/campaigns/${campaignId}`)} className="border-border gap-2">
          <ArrowLeft className="h-4 w-4" /> Back to Campaign
        </Button>
      </div>
    );
  }

  const handleContentChange = (value: string) => {
    setEditedContent(value);
    setIsDirty(value !== asset.text_content);
  };

  return (
    <div>
      {/* Nav */}
      <div className="mb-4">
        <Button variant="ghost" onClick={() => navigate(`/campaigns/${campaignId}`)} className="text-muted-foreground gap-1.5 -ml-2">
          <ArrowLeft className="h-4 w-4" /> {campaign?.name ?? "Campaign"}
        </Button>
      </div>

      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 mb-6">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-foreground">{asset.title}</h1>
            <StatusBadge status={effectiveAssetStatus} />
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {(ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type)} · v{asset.version_number} · Updated {formatDistanceToNow(new Date(asset.updated_at), { addSuffix: true })}
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {isTextEditable && isDirty && (
            <Button size="sm" className="gradient-primary text-primary-foreground gap-1.5"
              disabled={saveMutation.isPending} onClick={() => saveMutation.mutate()}>
              {saveMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Version
            </Button>
          )}
          {effectiveAssetStatus === "completed" && (asset.text_content || editedContent) && (
            <CopyButton getText={() => editedContent ?? asset.text_content} />
          )}
          <Button variant="outline" size="sm" className="border-border gap-1.5"
            onClick={() => setShowVersions(!showVersions)}>
            <History className="h-3.5 w-3.5" /> History ({versions.length})
            {showVersions ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
          </Button>
          <Button variant="outline" size="sm" className="border-border gap-1.5"
            disabled={regenMutation.isPending || effectiveAssetStatus === "generating"}
            onClick={() => setRegenDialogOpen(true)}>
            {regenMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Regenerate
          </Button>
          {isSocialAsset && effectiveAssetStatus === "completed" && (
            <Button size="sm" className="gradient-primary text-primary-foreground gap-1.5"
              onClick={() => setScheduleDialogOpen(true)}>
              <CalendarClock className="h-3.5 w-3.5" /> Publish / Schedule
            </Button>
          )}
        </div>
      </div>

      {/* Schedule dialog (social captions only) */}
      {isSocialAsset && (() => {
        const captions = ((asset.content as any)?.captions ?? []) as any[];
        const currentCaption = captions[socialPostIndex];
        const assocs = ((asset.content as any)?.image_associations ?? null) as Record<string, string> | null;
        const associatedId = assocs?.[String(socialPostIndex)];
        let chosenImage: AssetImage | undefined;
        if (associatedId) {
          chosenImage =
            assetImages.find((i) => i.id === associatedId) ||
            campaignImagesLibrary.find((i) => i.id === associatedId);
        }
        if (!chosenImage) chosenImage = assetImages.find((i) => i.variation_index === socialPostIndex);
        if (!chosenImage) chosenImage = assetImages.find((i) => i.status === "completed" && i.public_url);
        return currentCaption ? (
          <ScheduleSocialDialog
            open={scheduleDialogOpen}
            onOpenChange={setScheduleDialogOpen}
            campaignId={campaignId!}
            campaignAssetId={assetId!}
            caption={currentCaption}
            image={chosenImage as any}
            onScheduled={() => navigate("/publishing")}
          />
        ) : null;
      })()}


      {/* Regenerate dialogs */}
      <RegenerateDialog
        open={regenDialogOpen}
        onOpenChange={setRegenDialogOpen}
        onConfirm={(instructions) => regenMutation.mutate(instructions)}
        isPending={regenMutation.isPending}
        title="Regenerate Content"
      />
      <RegenerateDialog
        open={regenImageDialogOpen}
        onOpenChange={setRegenImageDialogOpen}
        onConfirm={(instructions) => regenImageMutation.mutate({ variationIndex: pendingImageVariation, userInstructions: instructions })}
        isPending={regenImageMutation.isPending}
        title="Regenerate Image"
        description="Provide optional instructions for how you'd like the image changed. Leave blank for a completely new variation."
      />

      {/* Image overlay editor */}
      {editorImage && campaign?.user_id && asset && (
        <ImageOverlayEditor
          open={!!editorImage}
          onOpenChange={(o) => { if (!o) setEditorImage(null); }}
          baseImage={{
            id: editorImage.id,
            campaign_id: editorImage.campaign_id ?? campaignId!,
            campaign_asset_id: editorImage.campaign_asset_id ?? asset.id,
            file_path: editorImage.file_path ?? null,
            public_url: editorImage.public_url ?? null,
          }}
          ownerId={campaign.user_id}
          campaignAssetId={asset.id}
        />
      )}



      {/* Confirm full campaign regeneration */}
      <AlertDialog open={confirmRegenAllOpen} onOpenChange={setConfirmRegenAllOpen}>
        <AlertDialogContent className="bg-background border-border">
          <AlertDialogHeader>
            <AlertDialogTitle className="text-foreground">Regenerate Entire Campaign?</AlertDialogTitle>
            <AlertDialogDescription className="text-muted-foreground">
              This will regenerate ALL assets for this campaign from scratch. Your current assets will be overwritten. This action uses AI credits and takes several minutes.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel className="border-border">Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={async () => {
                setConfirmRegenAllOpen(false);
                setRegenAllPending(true);
                try {
                  const { error } = await supabase.functions.invoke("enqueue-campaign-generation", {
                    body: { campaign_id: campaignId },
                  });
                  if (error) throw error;
                  toast.success("Full regeneration enqueued");
                  qc.invalidateQueries({ queryKey: ["campaign-assets", campaignId] });
                  qc.invalidateQueries({ queryKey: ["campaign", campaignId] });
                } catch (err: any) {
                  toast.error(err.message ?? "Failed to enqueue");
                } finally {
                  setRegenAllPending(false);
                }
              }}
            >
              Yes, Regenerate Everything
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Main content area */}
        <div className="lg:col-span-2">
          {isTextEditable && effectiveAssetStatus === "completed" ? (
            <Tabs defaultValue="preview" className="w-full">
              <TabsList className="bg-muted w-full justify-start mb-3">
                <TabsTrigger value="preview" className="gap-1.5"><Eye className="h-3.5 w-3.5" /> Preview</TabsTrigger>
                {assetTypeRequiresImages(asset.asset_type) && (
                  <TabsTrigger value="images" className="gap-1.5"><ImageIcon className="h-3.5 w-3.5" /> Images {assetImages.length > 0 && `(${assetImages.length})`}</TabsTrigger>
                )}
                <TabsTrigger value="editor" className="gap-1.5"><Pencil className="h-3.5 w-3.5" /> Editor</TabsTrigger>
              </TabsList>
              <TabsContent value="preview">
                <PlatformPreviewPanel
                  textContent={editedContent ?? asset.text_content}
                  assetType={asset.asset_type}
                  images={assetImages}
                  imagePool={isSocialAsset ? campaignImagesLibrary : undefined}
                  content={asset.content}
                  socialPostIndex={isSocialAsset ? socialPostIndex : undefined}
                  onSocialPostIndexChange={isSocialAsset ? setSocialPostIndex : undefined}
                />
                <RefineComposer
                  conversationHistory={((asset.content as any)?.conversation_history ?? []) as Array<{ role: string; content: string }>}
                  disabled={((effectiveAssetStatus as string) === "generating") || ((effectiveAssetStatus as string) === "queued")}
                  pending={regenMutation.isPending}
                  onSubmit={async (text) => { await regenMutation.mutateAsync(text); }}
                />
                {isSocialAsset && (
                  <SocialPostImagePanel
                    activeIndex={socialPostIndex}
                    assetId={asset.id}
                    assetImages={assetImages}
                    libraryImages={campaignImagesLibrary}
                    imageAssociations={((asset.content as any)?.image_associations ?? null) as Record<string, string> | null}
                    tab={socialImageTab}
                    onTabChange={setSocialImageTab}
                    onRegenerate={(variationIndex, clearAssociation) => {
                      if (clearAssociation) {
                        assignImageMutation.mutate({ postIndex: socialPostIndex, imageId: null });
                      }
                      setPendingImageVariation(variationIndex);
                      setRegenImageDialogOpen(true);
                    }}
                    onAssign={(imageId) => assignImageMutation.mutate({ postIndex: socialPostIndex, imageId })}
                    isAssigning={assignImageMutation.isPending}
                    regenerateDisabled={regenImageMutation.isPending}
                    onEdit={(img) => setEditorImage(img)}
                  />
                )}
              </TabsContent>
              {assetTypeRequiresImages(asset.asset_type) && (
                <TabsContent value="images">
                  <AssetImageGallery
                    images={assetImages}
                    onRegenerate={(variationIndex) => { setPendingImageVariation(variationIndex); setRegenImageDialogOpen(true); }}
                    isRegenerating={regenImageMutation.isPending}
                    onEdit={(img) => setEditorImage(img)}
                  />
                </TabsContent>
              )}
              <TabsContent value="editor">
                <div className="glass-panel rounded-xl overflow-hidden">
                  <div className="flex items-center justify-between px-4 py-2 border-b border-border/50 bg-muted/30">
                    <span className="text-xs font-medium text-muted-foreground">Editor</span>
                    {isDirty && <span className="text-xs text-warning">Unsaved changes</span>}
                  </div>
                  <Textarea
                    value={editedContent ?? ""}
                    onChange={(e) => handleContentChange(e.target.value)}
                    className="border-0 rounded-none bg-transparent text-foreground text-sm font-mono min-h-[500px] resize-y focus-visible:ring-0 focus-visible:ring-offset-0 p-4"
                  />
                  {(() => {
                    const stats = getTextStats(editedContent);
                    return (
                      <div className="flex items-center justify-between px-4 py-1.5 border-t border-border/50 bg-muted/20 text-xs text-muted-foreground">
                        <span>{stats.words} words</span>
                        <span>{stats.chars} characters</span>
                      </div>
                    );
                  })()}
                </div>
              </TabsContent>
            </Tabs>
          ) : asset.asset_type === "generated_images" && asset.file_path ? (
            <div className="glass-panel rounded-xl p-6 space-y-4">
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <ImageIcon className="h-4 w-4" /> File Asset
              </div>
              <div className="bg-muted rounded-lg p-4 text-center">
                <p className="text-sm text-foreground break-all">{asset.file_path}</p>
                <p className="text-xs text-muted-foreground mt-1">Preview available after generation</p>
              </div>
              {asset.text_content && (
                <div>
                  <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">Text Content</h4>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{asset.text_content}</p>
                </div>
              )}
            </div>
          ) : effectiveAssetStatus === "generating" || effectiveAssetStatus === "queued" ? (
            <div className="glass-panel rounded-xl p-12 flex flex-col items-center justify-center gap-4">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
              <p className="text-sm text-muted-foreground">
                {effectiveAssetStatus === "generating" ? "Generating content..." : "Waiting in queue..."}
              </p>
            </div>
          ) : effectiveAssetStatus === "failed" ? (
            <div className="glass-panel rounded-xl p-8 text-center space-y-3">
              <div className="rounded-xl bg-destructive/10 p-4 inline-block mx-auto">
                <FileText className="h-8 w-8 text-destructive" />
              </div>
              <h3 className="text-sm font-semibold text-foreground">Generation Failed</h3>
              <p className="text-xs text-muted-foreground">Click Regenerate to try again.</p>
            </div>
          ) : (
            <div className="glass-panel rounded-xl p-6">
              <h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">Content</h4>
              <p className="text-sm text-foreground whitespace-pre-wrap">{asset.text_content ?? "No content yet."}</p>
            </div>
          )}
        </div>

        {/* Sidebar */}
        <div className="space-y-4">
          {/* Asset Info */}
          <div className="glass-panel rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Details</h3>
            <div className="space-y-2 text-xs">
              <InfoRow label="Type" value={ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type} />
              <InfoRow label="Status" value={<StatusBadge status={effectiveAssetStatus} />} />
              <InfoRow label="Version" value={`v${asset.version_number}`} />
              <InfoRow label="Created" value={format(new Date(asset.created_at), "MMM d, yyyy HH:mm")} />
              <InfoRow label="Updated" value={format(new Date(asset.updated_at), "MMM d, yyyy HH:mm")} />
              {asset.preview_url && <InfoRow label="Preview" value={<a href={asset.preview_url} target="_blank" rel="noreferrer" className="text-primary underline">Open</a>} />}
            </div>
          </div>

          {/* Quick actions */}
          <div className="glass-panel rounded-xl p-4 space-y-2">
            <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">Actions</h3>
            <Button variant="outline" size="sm" className="w-full border-border gap-1.5 justify-start"
              disabled={regenMutation.isPending} onClick={() => setRegenDialogOpen(true)}>
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate This Asset
            </Button>
            <Button variant="outline" size="sm" className="w-full border-border gap-1.5 justify-start"
              disabled={regenAllPending}
              onClick={() => setConfirmRegenAllOpen(true)}>
              {regenAllPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
              Regenerate Full Campaign
            </Button>
            <Button variant="outline" size="sm" className="w-full border-border gap-1.5 justify-start"
              disabled={regenImageMutation.isPending || effectiveAssetStatus !== "completed"}
              onClick={() => { setPendingImageVariation(0); setRegenImageDialogOpen(true); }}>
              {regenImageMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImageIcon className="h-3.5 w-3.5" />}
              Generate / Regenerate Image
            </Button>
          </div>
        </div>
      </div>

      {/* Version history panel */}
      {showVersions && (
        <div className="mt-6">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2 mb-3">
            <Layers className="h-4 w-4 text-warning" /> Version History
          </h3>
          {versions.length === 0 ? (
            <div className="glass-panel rounded-xl p-6 text-center">
              <p className="text-sm text-muted-foreground">No version history yet. Edit and save to create versions.</p>
            </div>
          ) : (
            <div className="space-y-2">
              {versions.map((v: any) => (
                <div key={v.id} className="glass-panel rounded-xl p-4">
                  <div className="flex items-center justify-between mb-2">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center rounded-full bg-warning/10 text-warning px-2 py-0.5 text-xs font-medium">
                        v{v.version_number}
                      </span>
                      <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {format(new Date(v.created_at), "MMM d, yyyy HH:mm")}
                      </span>
                    </div>
                    <Button variant="outline" size="sm" className="border-border text-xs h-7 gap-1"
                      disabled={restoreMutation.isPending}
                      onClick={() => restoreMutation.mutate(v)}>
                      <RotateCcw className="h-3 w-3" /> Restore
                    </Button>
                  </div>
                  {v.text_content && (
                    <p className="text-xs text-foreground/70 line-clamp-4 whitespace-pre-wrap font-mono bg-muted/30 rounded-lg p-3">
                      {v.text_content}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

// ─── Image Gallery ────────────────────────────────────────────────────
function AssetImageGallery({ images, onRegenerate, isRegenerating, onEdit }: {
  images: AssetImage[];
  onRegenerate: (variationIndex: number) => void;
  isRegenerating: boolean;
  onEdit?: (img: AssetImage) => void;
}) {
  if (images.length === 0) {
    return (
      <div className="glass-panel rounded-xl p-8 text-center space-y-3">
        <ImageIcon className="h-10 w-10 text-muted-foreground mx-auto" />
        <h3 className="text-sm font-semibold text-foreground">No images generated yet</h3>
        <p className="text-xs text-muted-foreground">
          Images are generated automatically when the campaign completes. You can also trigger image generation from the Actions panel.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="columns-1 sm:columns-2 gap-4 space-y-4">
        {images.map((img) => (
          <div key={img.id} className="glass-panel rounded-xl overflow-hidden break-inside-avoid">
            {img.status === "completed" && img.public_url ? (
              <img
                src={img.public_url}
                alt={`Variation ${img.variation_index + 1}`}
                className="w-full h-auto block"
                onError={async (e) => {
                  if (!img.file_path) return;
                  const target = e.target as HTMLImageElement;
                  if (target.dataset.refreshed === "1") return;
                  target.dataset.refreshed = "1";
                  const { data } = await supabase.storage
                    .from("campaign-assets")
                    .createSignedUrl(img.file_path, 86400);
                  if (data?.signedUrl) target.src = data.signedUrl;
                }}
              />
            ) : img.status === "generating" || img.status === "queued" ? (
              <div className="aspect-video flex items-center justify-center bg-muted/50">
                <div className="text-center">
                  <Loader2 className="h-6 w-6 animate-spin text-primary mx-auto mb-1" />
                  <p className="text-xs text-muted-foreground">
                    {img.status === "generating" ? "Generating..." : "Queued..."}
                  </p>
                </div>
              </div>
            ) : (
              <div className="aspect-video flex items-center justify-center bg-destructive/5">
                <p className="text-xs text-destructive">Failed</p>
              </div>
            )}
            <div className="p-3 flex items-center justify-between gap-2">
              <span className="text-xs text-muted-foreground">Variation {img.variation_index + 1}</span>
              <div className="flex gap-1">
                {onEdit && img.status === "completed" && img.file_path && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs border-border gap-1"
                    onClick={() => onEdit(img)}
                  >
                    <Wand2 className="h-3 w-3" /> Edit / Brand
                  </Button>
                )}
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs border-border gap-1"
                  disabled={isRegenerating || img.status === "generating"}
                  onClick={() => onRegenerate(img.variation_index)}
                >
                  <RefreshCw className="h-3 w-3" /> Regenerate
                </Button>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

// ─── Social Post Image Panel (per-post image management) ──────────────
function SocialPostImagePanel({
  activeIndex,
  assetId,
  assetImages,
  libraryImages,
  imageAssociations,
  tab,
  onTabChange,
  onRegenerate,
  onAssign,
  isAssigning,
  regenerateDisabled,
  onEdit,
}: {
  activeIndex: number;
  assetId: string;
  assetImages: AssetImage[];
  libraryImages: AssetImage[];
  imageAssociations: Record<string, string> | null;
  tab: "this" | "library";
  onTabChange: (tab: "this" | "library") => void;
  onRegenerate: (variationIndex: number, clearAssociation: boolean) => void;
  onAssign: (imageId: string) => void;
  isAssigning: boolean;
  regenerateDisabled: boolean;
  onEdit?: (img: AssetImage) => void;
}) {
  // Resolve current image for active post: association → positional → first completed.
  const associatedId = imageAssociations?.[String(activeIndex)] ?? null;
  const associatedImg = associatedId
    ? assetImages.find((img) => img.id === associatedId) ??
      libraryImages.find((img) => img.id === associatedId)
    : undefined;
  const positionalImg = assetImages.find((img) => img.variation_index === activeIndex);
  const fallbackImg = assetImages.find((img) => img.status === "completed" && img.public_url);
  const currentImage = associatedImg ?? positionalImg ?? fallbackImg;

  // Determine regen target:
  // CASE 1 — current image belongs to THIS asset → regen its variation_index in place.
  // CASE 2 — current image belongs to a DIFFERENT asset → regen positional and clear association.
  const currentIsThisAsset = !!currentImage && (
    currentImage.campaign_asset_id === assetId ||
    assetImages.some((img) => img.id === currentImage.id)
  );
  const handleRegenerate = () => {
    if (currentImage && currentIsThisAsset) {
      onRegenerate(currentImage.variation_index, false);
    } else {
      onRegenerate(activeIndex, true);
    }
  };

  const refreshThumb = async (
    e: React.SyntheticEvent<HTMLImageElement>,
    file_path: string | null,
  ) => {
    if (!file_path) return;
    const target = e.target as HTMLImageElement;
    if (target.dataset.refreshed === "1") return;
    target.dataset.refreshed = "1";
    const { data } = await supabase.storage
      .from("campaign-assets")
      .createSignedUrl(file_path, 86400);
    if (data?.signedUrl) target.src = data.signedUrl;
  };

  return (
    <div className="glass-panel rounded-xl p-4 mt-4 space-y-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Post Image</h3>
          <p className="text-xs text-muted-foreground">
            Manage the image for post {activeIndex + 1}.
          </p>
        </div>
        <div className="flex gap-1.5">
          <button
            onClick={() => onTabChange("this")}
            className={cn(
              "px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
              tab === "this"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            This Post
          </button>
          <button
            onClick={() => onTabChange("library")}
            className={cn(
              "px-3 py-1.5 text-xs font-medium rounded-lg transition-all",
              tab === "library"
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground",
            )}
          >
            Campaign Library ({libraryImages.length})
          </button>
        </div>
      </div>

      {tab === "this" ? (
        <div className="space-y-3">
          {currentImage && currentImage.status === "completed" && currentImage.public_url ? (
            <div className="rounded-lg overflow-hidden border border-border bg-muted">
              <img
                src={currentImage.public_url}
                alt={`Post ${activeIndex + 1} image`}
                className="w-full h-auto block max-h-[420px] object-contain mx-auto"
                onError={(e) => refreshThumb(e, currentImage.file_path)}
              />
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border bg-muted/40 px-6 py-10 text-center space-y-2">
              <ImageIcon className="h-8 w-8 text-muted-foreground mx-auto" />
              <p className="text-xs text-muted-foreground">No image assigned to this post yet.</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            {onEdit && currentImage && currentImage.status === "completed" && currentImage.file_path && (
              <Button
                variant="outline"
                size="sm"
                className="border-border gap-1.5"
                onClick={() => onEdit(currentImage)}
              >
                <Wand2 className="h-3.5 w-3.5" /> Edit / Brand
              </Button>
            )}
            <Button
              variant="outline"
              size="sm"
              className="border-border gap-1.5"
              disabled={regenerateDisabled}
              onClick={handleRegenerate}
            >
              <RefreshCw className="h-3.5 w-3.5" /> Regenerate Image
            </Button>
          </div>
        </div>
      ) : libraryImages.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-muted/40 px-6 py-10 text-center space-y-2">
          <ImageIcon className="h-8 w-8 text-muted-foreground mx-auto" />
          <p className="text-xs text-muted-foreground">
            No images in this campaign yet. Generate banner, image-prompt, or other social images first.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
          {libraryImages.map((img) => {
            const isSelected = img.id === associatedId;
            return (
              <button
                key={img.id}
                type="button"
                disabled={isAssigning}
                onClick={() => onAssign(img.id)}
                className={cn(
                  "relative aspect-square rounded-lg overflow-hidden border bg-muted transition-all",
                  isSelected
                    ? "border-primary ring-2 ring-primary"
                    : "border-border hover:border-primary/50",
                  isAssigning && "opacity-60 cursor-wait",
                )}
              >
                {img.public_url ? (
                  <img
                    src={img.public_url}
                    alt={`Library image ${img.variation_index + 1}`}
                    className="w-full h-full object-cover"
                    onError={(e) => refreshThumb(e, img.file_path)}
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center">
                    <ImageIcon className="h-4 w-4 text-muted-foreground" />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ─── Refine Composer (chat-to-edit) ──────────────────────────────────
const REFINE_PREFIX = "Please regenerate this content with the following changes:";

function RefineComposer({
  conversationHistory,
  disabled,
  pending,
  onSubmit,
}: {
  conversationHistory: Array<{ role: string; content: string }>;
  disabled: boolean;
  pending: boolean;
  onSubmit: (text: string) => Promise<void>;
}) {
  const [value, setValue] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);

  const refinements = (conversationHistory ?? [])
    .filter((m) => m && m.role === "user" && typeof m.content === "string" && m.content.startsWith(REFINE_PREFIX))
    .map((m) => m.content.slice(REFINE_PREFIX.length).trim())
    .filter((t) => t.length > 0);

  const isBusy = disabled || pending;

  const handleSend = async () => {
    const text = value.trim();
    if (!text || isBusy) return;
    try {
      await onSubmit(text);
      setValue("");
    } catch {
      // toast handled upstream
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  return (
    <div className="mt-4 space-y-2">
      {refinements.length > 0 && (
        <div className="glass-panel rounded-xl overflow-hidden">
          <button
            type="button"
            onClick={() => setHistoryOpen((v) => !v)}
            className="w-full flex items-center justify-between px-4 py-2 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <span className="inline-flex items-center gap-1.5">
              <MessageSquare className="h-3.5 w-3.5" /> Refinement history ({refinements.length})
            </span>
            {historyOpen ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
          </button>
          {historyOpen && (
            <div className="px-4 pb-3 space-y-2 border-t border-border/50 pt-3">
              {refinements.map((text, i) => (
                <div key={i} className="flex justify-end">
                  <div className="max-w-[85%] rounded-2xl rounded-br-sm bg-primary/15 text-foreground text-xs px-3 py-2 whitespace-pre-wrap">
                    {text}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="glass-panel rounded-xl p-3">
        <div className="flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-muted-foreground mb-2">
          <Sparkles className="h-3 w-3 text-primary" /> Refine with AI
        </div>
        <div className="flex items-end gap-2">
          <Textarea
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={isBusy}
            placeholder="Tell the AI how to change this… e.g. 'make it punchier', 'shorter', 'lead with the urgency angle'"
            className="min-h-[60px] max-h-40 resize-y bg-muted/30 border-border/60 text-sm focus-visible:ring-1"
          />
          <Button
            type="button"
            size="sm"
            className="gradient-primary text-primary-foreground gap-1.5 shrink-0"
            disabled={isBusy || value.trim().length === 0}
            onClick={() => void handleSend()}
          >
            {pending || disabled ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Send className="h-3.5 w-3.5" />
            )}
            Refine
          </Button>
        </div>
        <p className="mt-2 text-[10px] text-muted-foreground">
          Enter to send · Shift+Enter for newline · Builds on prior refinements
        </p>
      </div>
    </div>
  );
}
