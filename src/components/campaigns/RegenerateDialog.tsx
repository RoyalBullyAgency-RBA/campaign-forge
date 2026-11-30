import { useState } from "react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { RefreshCw, Loader2 } from "lucide-react";

interface RegenerateDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (userInstructions: string) => void;
  isPending: boolean;
  title?: string;
  description?: string;
}

export function RegenerateDialog({
  open,
  onOpenChange,
  onConfirm,
  isPending,
  title = "Regenerate Content",
  description = "Provide optional instructions for what you'd like changed. Leave blank for a completely new variation.",
}: RegenerateDialogProps) {
  const [instructions, setInstructions] = useState("");

  const handleConfirm = () => {
    onConfirm(instructions.trim());
    setInstructions("");
  };

  const handleOpenChange = (value: boolean) => {
    if (!value) setInstructions("");
    onOpenChange(value);
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <RefreshCw className="h-4 w-4 text-primary" />
            {title}
          </DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        <Textarea
          placeholder="e.g. Make the tone more casual, use shorter sentences, focus on the urgency angle..."
          value={instructions}
          onChange={(e) => { setInstructions(e.target.value); }}
          className="min-h-[120px] resize-y"
        />
        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => { handleOpenChange(false); }} disabled={isPending}>
            Cancel
          </Button>
          <Button onClick={handleConfirm} disabled={isPending} className="gap-1.5">
            {isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Regenerate
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
