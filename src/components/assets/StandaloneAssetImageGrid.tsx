// Standalone asset images — private storage, per-variation state, retry.

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { AlertTriangle, Clock, Download, ImageIcon, Loader2, RefreshCw } from "lucide-react";
import { getStandaloneImageUrl, type StandaloneAssetImage } from "@/lib/standaloneAssetsApi";

function ImageTile({
  image,
  onRetry,
  retrying,
}: {
  image: StandaloneAssetImage;
  onRetry: (index: number) => void;
  retrying: boolean;
}) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (image.status === "completed" && image.file_path) {
      getStandaloneImageUrl(image.file_path)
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
          <div className="flex flex-col items-center gap-1.5 text-muted-foreground p-3 text-center">
            {image.status === "failed" ? (
              <AlertTriangle className="h-5 w-5 text-destructive" />
            ) : image.status === "generating" ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : image.status === "queued" ? (
              <Clock className="h-5 w-5" />
            ) : (
              <ImageIcon className="h-5 w-5" />
            )}
            <span className="text-xs">{statusLabel}</span>
            {image.status === "failed" && image.error_message && (
              <span className="text-[10px] text-destructive/80 line-clamp-2">{image.error_message}</span>
            )}
          </div>
        )}
      </div>
      <div className="flex items-center justify-between gap-1 px-2 py-1.5">
        <span className="text-[11px] text-muted-foreground truncate" title={image.prompt ?? ""}>
          #{image.variation_index + 1} · {statusLabel}
        </span>
        <div className="flex items-center gap-0.5 shrink-0">
          {image.status === "failed" && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              disabled={retrying}
              aria-label={`Retry image ${image.variation_index + 1}`}
              onClick={() => onRetry(image.variation_index)}
            >
              <RefreshCw className={`h-3 w-3 ${retrying ? "animate-spin" : ""}`} />
            </Button>
          )}
          {url && (
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6"
              aria-label={`Download image ${image.variation_index + 1}`}
              onClick={() => window.open(url, "_blank", "noopener")}
            >
              <Download className="h-3 w-3" />
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}

export function StandaloneAssetImageGrid({
  images,
  onRetry,
  retrying,
}: {
  images: StandaloneAssetImage[];
  onRetry: (index?: number) => void;
  retrying: boolean;
}) {
  if (images.length === 0) return null;
  const anyFailed = images.some((i) => i.status === "failed");

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold">Generated images</h3>
        {anyFailed && (
          <Button variant="outline" size="sm" disabled={retrying} onClick={() => onRetry()}>
            <RefreshCw className={`h-3.5 w-3.5 mr-1.5 ${retrying ? "animate-spin" : ""}`} />
            Retry failed
          </Button>
        )}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {images.map((img) => (
          <ImageTile key={img.id} image={img} onRetry={(i) => onRetry(i)} retrying={retrying} />
        ))}
      </div>
    </div>
  );
}
