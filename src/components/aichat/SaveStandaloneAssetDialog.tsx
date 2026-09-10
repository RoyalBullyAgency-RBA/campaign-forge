// Explicit conversion of a completed Chat Output into a Standalone Asset.

import { useEffect, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Loader2 } from "lucide-react";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";

export function SaveStandaloneAssetDialog({
  open,
  onOpenChange,
  defaultTitle,
  assetType,
  imagesPending,
  isSaving,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  defaultTitle: string;
  assetType: string;
  imagesPending: number;
  isSaving: boolean;
  onConfirm: (title: string) => void;
}) {
  const [title, setTitle] = useState(defaultTitle);

  useEffect(() => {
    if (open) setTitle(defaultTitle);
  }, [open, defaultTitle]);

  const canSave = title.trim().length > 0 && !isSaving;

  return (
    <Dialog open={open} onOpenChange={(next) => !isSaving && onOpenChange(next)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>Save as Asset</DialogTitle>
          <DialogDescription>
            This creates a separate, editable Standalone Asset — a snapshot of this Chat Output.
            Later messages in this conversation will not change it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-1">
          <div className="space-y-1.5">
            <Label htmlFor="standalone-asset-title">Title</Label>
            <Input
              id="standalone-asset-title"
              value={title}
              autoFocus
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && canSave) onConfirm(title.trim());
              }}
            />
          </div>

          <div className="space-y-1.5">
            <Label>Asset type</Label>
            <div>
              <Badge variant="secondary">{ASSET_TYPE_LABELS[assetType] ?? assetType}</Badge>
            </div>
          </div>

          {imagesPending > 0 && (
            <p className="text-xs text-muted-foreground">
              {imagesPending} image{imagesPending > 1 ? "s are" : " is"} still generating. The
              Standalone Asset is saved now and each image is attached to it automatically as it
              finishes.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={() => canSave && onConfirm(title.trim())} disabled={!canSave}>
            {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            Save as Asset
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
