// Generated images belonging to one Chat Output, with per-variation state.

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Download, ImageIcon, Loader2, AlertTriangle, RefreshCw, Clock } from "lucide-react";
import { getChatFileUrl, retryMessageImages, type AiChatMessageImage } from "@/lib/aiChatApi";
import { toast } from "sonner";

function ImageTile({ image }: { image: AiChatMessageImage }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (image.status === "completed" && image.file_path) {
      getChatFileUrl(image.file_path)
        .then((u) => !cancelled && setUrl(u))
        .catch(() => !cancelled && setUrl(null));
    } else {
      setUrl(null);
    }
    return () => {
      cancelled = true;
    };
  }, [image.file_path, image.status]);

  const statusLabel =
    image.status === "completed"
      ? "Ready"
      : image.status === "failed"
        ? "Failed"
        : image.status === "generating"
          ? "Generating"
          : "Queued";

  return (
    <div className="rounded-lg border border-border bg-muted/30 overflow-hidden">
      <div className="aspect-square flex items-center justify-center bg-muted/40">
        {url ? (
          <img
            src={url}
            alt={image.prompt ?? `Generated image ${image.variation_index + 1}`}
            className="h-full w-full object-cover"
            loading="lazy"
          />
        ) : (
          <div className="flex flex-col items-center gap-1.5 text-muted-foreground p-2 text-center">
            {image.status === "failed" ? (
              <AlertTriangle className="h-4 w-4 text-destructive" />
            ) : image.status === "generating" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : image.status === "queued" ? (
              <Clock className="h-4 w-4" />
            ) : (
              <ImageIcon className="h-4 w-4" />
            )}
            <span className="text-[10px]">{statusLabel}</span>
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-1 px-2 py-1">
        <span className="text-[10px] text-muted-foreground truncate" title={image.prompt ?? ""}>
          #{image.variation_index + 1} · {statusLabel}
        </span>
        {url && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0"
            aria-label={`Download image ${image.variation_index + 1}`}
            onClick={() => window.open(url, "_blank", "noopener")}
          >
            <Download className="h-3 w-3" />
          </Button>
        )}
      </div>
    </div>
  );
}

export function AiChatImageGrid({
  messageId,
  images,
}: {
  messageId: string;
  images: AiChatMessageImage[];
}) {
  const qc = useQueryClient();
  const [retrying, setRetrying] = useState(false);
  if (images.length === 0) return null;

  const failed = images.filter((i) => i.status === "failed");

  const retry = async () => {
    setRetrying(true);
    try {
      await retryMessageImages(messageId);
      toast.success("Retrying image generation");
      qc.invalidateQueries({ queryKey: ["ai-chat", "images"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not retry image generation");
    } finally {
      setRetrying(false);
    }
  };

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2">
        {images.map((image) => (
          <ImageTile key={image.id} image={image} />
        ))}
      </div>
      {failed.length > 0 && (
        <Button
          variant="outline"
          size="sm"
          className="h-7 text-xs gap-1"
          onClick={retry}
          disabled={retrying}
        >
          {retrying ? <Loader2 className="h-3 w-3 animate-spin" /> : <RefreshCw className="h-3 w-3" />}
          Retry {failed.length} failed image{failed.length > 1 ? "s" : ""}
        </Button>
      )}
    </div>
  );
}
