import { useEffect, useState } from "react";
import ReactMarkdown from "react-markdown";
import { CopyButton } from "@/components/shared/CopyButton";
import { ImageIcon, Loader2, RefreshCw, Download } from "lucide-react";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

interface ItemImage {
  prompt?: string | null;
  alt_text?: string | null;
  aspect_ratio?: string | null;
  orientation?: string | null;
  style_notes?: string | null;
  public_url?: string | null;
  file_path?: string | null;
  status?: string | null;
}

interface ItemTextContent {
  format?: string | null;
  body?: string | null;
}

export interface CustomAssetItem {
  index: number;
  kind: "text" | "image" | "mixed";
  item_title?: string | null;
  text_content?: ItemTextContent | null;
  image?: ItemImage | null;
  notes?: string | null;
}

function TextBlock({ text }: { text: ItemTextContent }) {
  const body = text.body ?? "";
  const format = text.format ?? "markdown";
  if (!body.trim()) {
    return <p className="text-xs text-muted-foreground italic">No content</p>;
  }
  if (format === "html") {
    return (
      <div
        className="chat-prose max-w-none break-words"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(body) }}
      />
    );
  }
  if (format === "plain") {
    return <p className="text-sm text-foreground whitespace-pre-wrap">{body}</p>;
  }
  return (
    <div className="chat-prose max-w-none break-words">
      <ReactMarkdown>{body}</ReactMarkdown>
    </div>
  );
}

function ImageBlock({
  image,
  title,
  customAssetId,
  itemIndex,
}: {
  image: ItemImage;
  title?: string | null | undefined;
  customAssetId?: string | undefined;
  itemIndex?: number;
}) {
  const [busy, setBusy] = useState(false);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const status = image.status ?? "pending";

  useEffect(() => {
    let cancelled = false;
    setSignedUrl(null);
    if (!image.file_path) return;
    (async () => {
      const { data, error } = await supabase
        .storage
        .from("campaign-assets")
        .createSignedUrl(image.file_path!, 86400);
      if (!cancelled && !error && data?.signedUrl) {
        setSignedUrl(data.signedUrl);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [image.file_path]);

  const displayUrl = signedUrl ?? image.public_url ?? null;

  const regenerate = async () => {
    if (!customAssetId || typeof itemIndex !== "number" || busy) return;
    setBusy(true);
    try {
      const { data: { session } } = await supabase.auth.getSession();
      const res = await fetch(
        `${import.meta.env["VITE_SUPABASE_URL"]}/functions/v1/generate-custom-asset-images`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token ?? import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"]}`,
            apikey: import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"],
          },
          body: JSON.stringify({ custom_asset_id: customAssetId, only_index: itemIndex }),
        },
      );
      if (!res.ok) throw new Error(`Failed (${String(res.status)})`);
      toast.success("Regenerating image…");
    } catch (e: any) {
      toast.error(e.message || "Failed to regenerate");
    } finally {
      setBusy(false);
    }
  };

  const download = () => {
    if (!displayUrl) return;
    const a = document.createElement("a");
    a.href = displayUrl;
    a.download = `item-${String(itemIndex ?? "image")}.png`;
    a.target = "_blank";
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const canRegenerate = customAssetId && typeof itemIndex === "number" && image.prompt;
  const showActions = canRegenerate || displayUrl;

  return (
    <div className="space-y-2">
      {displayUrl ? (
        <figure className="rounded-lg overflow-hidden border border-border/50 bg-muted/30">
          <img
            src={displayUrl}
            alt={image.alt_text ?? title ?? "Generated image"}
            className="w-full h-auto"
            loading="lazy"
          />
          {(image.alt_text || image.prompt) && (
            <figcaption className="text-[11px] text-muted-foreground p-2 border-t border-border/40">
              {image.alt_text || image.prompt}
            </figcaption>
          )}
        </figure>
      ) : (
        <div className="rounded-lg border border-dashed border-border/60 bg-muted/20 aspect-[16/9] flex flex-col items-center justify-center gap-2 text-muted-foreground">
          {status === "generating" || status === "pending" || status === "queued" ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              <span className="text-xs">
                {status === "generating" ? "Generating image…" : "Image generation pending"}
              </span>
            </>
          ) : (
            <>
              <ImageIcon className="h-5 w-5" />
              <span className="text-xs">
                {status === "failed" ? "Image generation failed" : "Image unavailable"}
              </span>
            </>
          )}
        </div>
      )}

      {showActions && (
        <div className="flex items-center gap-2">
          {canRegenerate && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={regenerate}
              disabled={busy || status === "generating"}
              className="h-7 text-xs gap-1"
            >
              {busy || status === "generating" ? (
                <Loader2 className="h-3 w-3 animate-spin" />
              ) : (
                <RefreshCw className="h-3 w-3" />
              )}
              Regenerate
            </Button>
          )}
          {displayUrl && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={download}
              className="h-7 text-xs gap-1"
            >
              <Download className="h-3 w-3" /> Download
            </Button>
          )}
        </div>
      )}

      {image.prompt && (
        <details className="text-[11px] text-muted-foreground">
          <summary className="cursor-pointer hover:text-foreground">Image details</summary>
          <div className="mt-1 space-y-1 pl-3 border-l border-border/40">
            <p><span className="font-medium">Prompt:</span> {image.prompt}</p>
            {image.aspect_ratio && (
              <p><span className="font-medium">Aspect ratio:</span> {image.aspect_ratio}</p>
            )}
            {image.style_notes && (
              <p><span className="font-medium">Style:</span> {image.style_notes}</p>
            )}
          </div>
        </details>
      )}
    </div>
  );
}

export function CustomAssetItemRenderer({
  item,
  customAssetId,
}: {
  item: CustomAssetItem;
  customAssetId?: string | undefined;
}) {
  const { kind, item_title, text_content, image, notes, index } = item;

  return (
    <div className="rounded-xl border border-border/60 bg-card/40 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            Item {index}
          </p>
          {item_title && (
            <h3 className="text-sm font-semibold text-foreground truncate">{item_title}</h3>
          )}
        </div>
        {text_content?.body && (
          <CopyButton getText={() => text_content.body ?? ""} size="icon" />
        )}
      </div>

      {kind === "text" && text_content && <TextBlock text={text_content} />}

      {kind === "image" && image && (
        <ImageBlock
          image={image}
          title={item_title}
          customAssetId={customAssetId}
          itemIndex={index}
        />
      )}

      {kind === "mixed" && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>{text_content && <TextBlock text={text_content} />}</div>
          <div>
            {image && (
              <ImageBlock
                image={image}
                title={item_title}
                customAssetId={customAssetId}
                itemIndex={index}
              />
            )}
          </div>
        </div>
      )}

      {notes && (
        <p className="text-[11px] text-muted-foreground italic border-t border-border/40 pt-2">
          {notes}
        </p>
      )}
    </div>
  );
}
