import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { LoadingState } from "@/components/shared/LoadingState";
import { ErrorState } from "@/components/shared/ErrorState";
import { EmptyState } from "@/components/shared/EmptyState";
import { Button } from "@/components/ui/button";
import { ArrowLeft, FileText, Sparkles, Info, AlertTriangle, Loader2 } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  CustomAssetItemRenderer,
  type CustomAssetItem,
} from "@/components/campaigns/CustomAssetItemRenderer";

/** Strip the assistant's fenced ```json:custom-asset block from raw markdown content */
function stripCustomAssetJsonBlock(text: string): string {
  if (!text) return "";
  return text
    .replace(/```json:custom-asset[\s\S]*?```/gi, "")
    // Also strip any trailing fenced ```json block in case the tag was lost
    .replace(/```json\s*\n\{[\s\S]*?"asset_type"\s*:\s*"custom_asset"[\s\S]*?\}\s*```/gi, "")
    .trim();
}

interface CustomAssetRow {
  id: string;
  campaign_id: string;
  title: string;
  custom_type_label: string | null;
  content: string;
  structured_content: any;
  source: string;
  images_status: string;
  created_at: string;
  updated_at: string;
}

export default function CustomAssetDetailPage() {
  const { id: campaignId, customAssetId } = useParams<{
    id: string;
    customAssetId: string;
  }>();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [rerunning, setRerunning] = useState(false);

  const handleRerunImages = async () => {
    if (!customAssetId) return;
    setRerunning(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const bearerToken = session?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/generate-custom-asset-images`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${bearerToken}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({ custom_asset_id: customAssetId }),
        }
      );
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.error ?? `Error ${resp.status}`);
      }
      toast.success("Image generation re-started");
      qc.invalidateQueries({ queryKey: ["custom-asset", customAssetId] });
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to re-run image generation");
    } finally {
      setRerunning(false);
    }
  };

  const { data: asset, isLoading, isError } = useQuery({
    queryKey: ["custom-asset", customAssetId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("custom_assets")
        .select("*")
        .eq("id", customAssetId!)
        .maybeSingle();
      if (error) throw error;
      return data as CustomAssetRow | null;
    },
    enabled: !!customAssetId,
  });

  // Realtime: refresh when this custom asset row changes (e.g. images finish)
  useEffect(() => {
    if (!customAssetId) return;
    const channel = supabase
      .channel(`custom-asset-${customAssetId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "custom_assets",
          filter: `id=eq.${customAssetId}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["custom-asset", customAssetId] });
        }
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [customAssetId, qc]);

  const { items, summary, deliveryNotes, sourceLabel } = useMemo(() => {
    const sc = asset?.structured_content as any;
    const scItems: CustomAssetItem[] = Array.isArray(sc?.items) ? sc.items : [];
    const sourceLabel =
      asset?.source === "chat_manual"
        ? "Saved from chat"
        : asset?.source === "chat_auto"
        ? "AI-generated"
        : "Custom asset";

    if (scItems.length > 0) {
      return {
        items: scItems,
        summary: typeof sc?.summary === "string" ? sc.summary : "",
        deliveryNotes:
          typeof sc?.delivery_notes === "string" ? sc.delivery_notes : null,
        sourceLabel,
      };
    }

    // Fallback: build a single text item from the raw `content` (legacy manual saves)
    const cleaned = stripCustomAssetJsonBlock(asset?.content ?? "");
    const fallback: CustomAssetItem[] = cleaned
      ? [
          {
            index: 1,
            kind: "text",
            item_title: null,
            text_content: { format: "markdown", body: cleaned },
            image: null,
            notes: null,
          },
        ]
      : [];
    return {
      items: fallback,
      summary: "",
      deliveryNotes: null,
      sourceLabel,
    };
  }, [asset]);

  if (isLoading) return <LoadingState />;
  if (isError || !asset) {
    return (
      <ErrorState
        title="Custom asset not found"
        message="It may have been deleted or you don't have access."
        onRetry={() => navigate(`/campaigns/${campaignId}`)}
      />
    );
  }

  return (
    <div className="container max-w-5xl py-6 space-y-6">
      {/* Back nav */}
      <Link
        to={`/campaigns/${campaignId}`}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Campaign
      </Link>

      {/* Header */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-start gap-3">
          <h1 className="text-2xl md:text-3xl font-bold text-foreground">
            {asset.title}
          </h1>
          {asset.custom_type_label && (
            <span className="inline-flex items-center gap-1 rounded-md bg-primary/10 text-primary px-2 py-1 text-xs font-medium">
              <Sparkles className="h-3 w-3" />
              {asset.custom_type_label}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1">
            <FileText className="h-3 w-3" />
            Custom asset
          </span>
          <span>·</span>
          <span>{sourceLabel}</span>
          <span>·</span>
          <span>Created {format(new Date(asset.created_at), "PP")}</span>
        </div>

        {summary && (
          <p className="text-sm text-muted-foreground max-w-3xl">{summary}</p>
        )}

        {deliveryNotes && (
          <div className="flex items-start gap-2 rounded-lg border border-border/50 bg-muted/30 p-3">
            <Info className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <p className="text-xs text-foreground">{deliveryNotes}</p>
          </div>
        )}
      </div>

      {/* Image failure banner */}
      {(asset.images_status === "failed" || asset.images_status === "partial") && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-warning/40 bg-warning/10 p-3">
          <div className="flex items-center gap-2 text-sm text-foreground">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0" />
            <span>
              {asset.images_status === "failed"
                ? "Image generation failed."
                : "Some images failed to generate."}
            </span>
          </div>
          <Button
            size="sm"
            variant="outline"
            onClick={handleRerunImages}
            disabled={rerunning}
          >
            {rerunning ? (
              <><Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> Re-running...</>
            ) : (
              "Re-run image generation"
            )}
          </Button>
        </div>
      )}

      {/* Items */}
      <div className="space-y-4">
        <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
          Items ({items.length})
        </p>

        {items.length === 0 ? (
          <EmptyState
            icon={FileText}
            title="No content"
            description="This custom asset does not contain any items yet."
          />
        ) : (
          items
            .slice()
            .sort((a, b) => (a.index ?? 0) - (b.index ?? 0))
            .map((it) => (
              <CustomAssetItemRenderer
                key={it.index}
                item={it}
                customAssetId={customAssetId}
              />
            ))
        )}
      </div>

      <div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => navigate(`/campaigns/${campaignId}`)}
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1.5" /> Back to Campaign
        </Button>
      </div>
    </div>
  );
}
