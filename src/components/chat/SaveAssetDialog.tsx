import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface SaveAssetDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: (title: string) => void;
  isSaving: boolean;
}

export function SaveAssetDialog({ open, onOpenChange, onSave, isSaving }: SaveAssetDialogProps) {
  const [title, setTitle] = useState("");

  const handleSave = () => {
    if (!title.trim()) return;
    onSave(title.trim());
    setTitle("");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground">Save as Custom Asset</DialogTitle>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <div>
            <Label className="text-foreground">Asset Title</Label>
            <Input
              placeholder="e.g. Twitter Thread, Press Release, FAQ..."
              value={title}
              onChange={(e) => { setTitle(e.target.value); }}
              onKeyDown={(e) => { if (e.key === "Enter") handleSave(); }}
              className="mt-1"
              autoFocus
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => { onOpenChange(false); }}>Cancel</Button>
          <Button onClick={handleSave} disabled={!title.trim() || isSaving}>
            {isSaving ? "Saving..." : "Save Asset"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
