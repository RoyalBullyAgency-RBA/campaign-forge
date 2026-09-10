import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import { FileText, Loader2, ArrowRight, MoreHorizontal, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { supabase } from "@/integrations/supabase/client";
import { formatDistanceToNow, isValid } from "date-fns";
import { toast } from "sonner";

type ImagesStatus = "none" | "queued" | "generating" | "ready" | "partial" | "failed";

interface CustomAssetCardProps {
  asset: {
    id: string;
    title: string;
    custom_type_label: string | null;
    structured_content: any;
    source: "chat_auto" | "chat_manual";
    images_status: ImagesStatus;
    created_at: string;
    conversation_id?: string | null;
  };
  campaignId: string;
}

function StatusPill({ status }: { status: Exclude<ImagesStatus, "none"> }) {
  if (status === "queued" || status === "generating") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 text-warning px-2 py-0.5 text-[10px]">
        <Loader2 className="h-2.5 w-2.5 animate-spin" />
        {status === "queued" ? "Images queued" : "Generating images"}
      </span>
    );
  }
  if (status === "ready") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-success/10 text-success px-2 py-0.5 text-[10px]">
        <span className="h-1.5 w-1.5 rounded-full bg-success" />
        Images ready
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-warning/10 text-warning px-2 py-0.5 text-[10px]">
        <span className="h-1.5 w-1.5 rounded-full bg-warning" />
        Some images failed
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 text-destructive px-2 py-0.5 text-[10px]">
      <span className="h-1.5 w-1.5 rounded-full bg-destructive" />
      Images failed
    </span>
  );
}

export function CustomAssetCard({ asset, campaignId }: CustomAssetCardProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [signedThumbnailUrl, setSignedThumbnailUrl] = useState<string | null>(null);

  const sc = asset.structured_content ?? {};
  const items: any[] = Array.isArray(sc.items) ? sc.items : [];
  const itemCount = items.length;
  const summary: string = typeof sc.summary === "string" ? sc.summary : "";
  const hasAnyImage = items.some((it) => it && it.image);
  const firstImage = items.find(
    (it) =>
      it?.image &&
      ((typeof it.image.file_path === "string" && it.image.file_path) ||
        (typeof it.image.public_url === "string" && it.image.public_url)),
  )?.image;
  const firstImageFilePath =
    typeof firstImage?.file_path === "string" && firstImage.file_path ? firstImage.file_path : null;
  const firstImagePublicUrl =
    typeof firstImage?.public_url === "string" && firstImage.public_url ? firstImage.public_url : null;
  const firstImageUrl = signedThumbnailUrl ?? firstImagePublicUrl;

  // Realtime: refresh list when this row updates (image status flips)
  useEffect(() => {
    const channel = supabase
      .channel(`custom-asset-card-${asset.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "custom_assets",
          filter: `id=eq.${asset.id}`,
        },
        () => {
          qc.invalidateQueries({ queryKey: ["custom-assets", campaignId] });
        },
      )
      .subscribe();

    // 3s polling fallback while images are still in flight
    const isInFlight =
      asset.images_status === "queued" || asset.images_status === "generating";
    const interval = isInFlight
      ? window.setInterval(() => {
          qc.invalidateQueries({ queryKey: ["custom-assets", campaignId] });
        }, 3000)
      : null;

    return () => {
      supabase.removeChannel(channel);
      if (interval !== null) window.clearInterval(interval);
    };
  }, [asset.id, asset.images_status, campaignId, qc]);

  useEffect(() => {
    let cancelled = false;
    setSignedThumbnailUrl(null);
    if (!firstImageFilePath) return;

    (async () => {
      const { data, error } = await supabase.storage
        .from("campaign-assets")
        .createSignedUrl(firstImageFilePath, 86400);
      if (!cancelled && !error && data?.signedUrl) {
        setSignedThumbnailUrl(data.signedUrl);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [firstImageFilePath]);

  const handleDelete = async () => {
    setDeleting(true);
    try {
      // 1. Best-effort: clean up storage objects associated with this custom asset.
      const items: any[] = Array.isArray(asset.structured_content?.items)
        ? asset.structured_content.items
        : [];
      const filePaths = items
        .map((it) => it?.image?.file_path)
        .filter((p): p is string => typeof p === "string" && p.length > 0);

      if (filePaths.length > 0) {
        // RLS limits this to the owner's own folder. Best-effort — storage failure
        // should not block DB deletion.
        const { error: storageErr } = await supabase.storage
          .from("campaign-assets")
          .remove(filePaths);
        if (storageErr) {
          console.warn("Failed to clean up custom-asset storage files:", storageErr);
        }
      }

      // 2. Delete the row.
      const { error } = await supabase.from("custom_assets").delete().eq("id", asset.id);
      if (error) throw error;

      toast.success("Custom asset deleted");
      qc.invalidateQueries({ queryKey: ["custom-assets", campaignId] });
      if (asset.conversation_id) {
        qc.invalidateQueries({ queryKey: ["conv-custom-assets", asset.conversation_id] });
      }
      setConfirmOpen(false);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to delete");
    } finally {
      setDeleting(false);
    }
  };

  const created = new Date(asset.created_at);
  const timeLabel = isValid(created) ? formatDistanceToNow(created, { addSuffix: true }) : "";

  return (
    <div className="glass-panel rounded-xl p-4 hover:border-primary/30 transition-all group flex flex-col relative">
      {/* Kebab menu */}
      <div className="absolute top-2 right-2 z-10 opacity-0 group-hover:opacity-100 transition-opacity">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="h-7 w-7">
              <MoreHorizontal className="h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem
              onClick={() => setConfirmOpen(true)}
              className="text-destructive focus:text-destructive"
            >
              <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Thumb */}
      <div className="rounded-lg bg-muted/40 border border-border/40 aspect-[16/9] mb-3 overflow-hidden flex items-center justify-center">
        {firstImageUrl ? (
          <img
            src={firstImageUrl}
            alt={asset.title}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <FileText className="h-7 w-7 text-muted-foreground/60" />
        )}
      </div>

      {/* Header: title + label badge */}
      <div className="flex items-start justify-between gap-2 mb-1">
        <h4 className="text-sm font-semibold text-foreground truncate flex-1 min-w-0">
          {asset.title}
        </h4>
        {asset.custom_type_label && (
          <span className="shrink-0 inline-block text-[10px] rounded-md bg-primary/10 text-primary px-1.5 py-0.5">
            {asset.custom_type_label}
          </span>
        )}
      </div>

      {/* Summary */}
      {summary && (
        <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{summary}</p>
      )}

      {/* Footer */}
      <div className="mt-auto pt-2 border-t border-border/50 flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-2 min-w-0">
          <span className="whitespace-nowrap">
            {itemCount} item{itemCount !== 1 ? "s" : ""}
          </span>
          {hasAnyImage && asset.images_status !== "none" && (
            <StatusPill status={asset.images_status as Exclude<ImagesStatus, "none">} />
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1 text-primary hover:text-primary"
          onClick={() => navigate(`/campaigns/${campaignId}/custom-assets/${asset.id}`)}
        >
          Open <ArrowRight className="h-3 w-3" />
        </Button>
      </div>

      {timeLabel && (
        <p className="text-[10px] text-muted-foreground/70 mt-1.5">{timeLabel}</p>
      )}

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this custom asset?</AlertDialogTitle>
            <AlertDialogDescription>
              "{asset.title}" will be permanently removed. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                handleDelete();
              }}
              disabled={deleting}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
