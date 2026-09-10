// "Save as Asset" action for one completed Chat Output.
// Nothing is ever saved without this explicit user action.

import { useState } from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { BookmarkPlus, Check, ExternalLink } from "lucide-react";
import { toast } from "sonner";
import { useSaveChatOutputAsAsset } from "@/hooks/useAiChat";
import type { AiChatMessage, AiChatMessageImage } from "@/lib/aiChatApi";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import { SaveStandaloneAssetDialog } from "./SaveStandaloneAssetDialog";

function deriveTitle(message: AiChatMessage) {
  const structured = message.structured_content as { title?: unknown } | null;
  const fromContent = typeof structured?.title === "string" ? structured.title.trim() : "";
  if (fromContent) return fromContent;
  return ASSET_TYPE_LABELS[message.asset_type ?? ""] ?? "Standalone Asset";
}

export function SaveAsAssetAction({
  message,
  images,
  savedAsset,
}: {
  message: AiChatMessage;
  images: AiChatMessageImage[];
  savedAsset: { id: string; title: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const save = useSaveChatOutputAsAsset();
  const imagesPending = images.filter(
    (i) => i.status === "queued" || i.status === "generating",
  ).length;

  if (savedAsset) {
    return (
      <>
        <span className="inline-flex items-center gap-1 px-1.5 text-[11px] text-muted-foreground">
          <Check className="h-3 w-3 text-primary" /> Saved
        </span>
        <Button asChild variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px]">
          <Link to={`/assets/${savedAsset.id}`}>
            <ExternalLink className="h-3 w-3" /> View Asset
          </Link>
        </Button>
      </>
    );
  }

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-primary"
        onClick={() => setOpen(true)}
        disabled={save.isPending}
      >
        <BookmarkPlus className="h-3 w-3" />
        Save as Asset
      </Button>

      <SaveStandaloneAssetDialog
        open={open}
        onOpenChange={setOpen}
        defaultTitle={deriveTitle(message)}
        assetType={message.asset_type ?? ""}
        imagesPending={imagesPending}
        isSaving={save.isPending}
        onConfirm={(title) => {
          if (save.isPending) return; // no double submission
          save.mutate(
            { messageId: message.id, title },
            {
              onSuccess: () => {
                setOpen(false);
                toast.success("Saved as a Standalone Asset");
              },
            },
          );
        }}
      />
    </>
  );
}
