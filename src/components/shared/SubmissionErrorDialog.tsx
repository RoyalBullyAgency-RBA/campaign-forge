import { AlertTriangle, Mail } from "lucide-react";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useSupportEmail } from "@/hooks/useSupportEmail";

export interface SubmissionError {
  title?: string;
  message: string;
  context?: string; // e.g. "Create Avatar"
  details?: string; // optional technical detail (for the support email body)
}

interface Props {
  error: SubmissionError | null;
  onClose: () => void;
}

export function SubmissionErrorDialog({ error, onClose }: Props) {
  const supportEmail = useSupportEmail();
  const open = !!error;

  const handleSendReport = () => {
    if (!error) return;
    const subject = `[Support] ${error.context ?? "Submission failed"}`;
    const bodyLines = [
      `Hello support team,`,
      ``,
      `I ran into an issue while using the app.`,
      ``,
      `Context: ${error.context ?? "n/a"}`,
      `Message: ${error.message}`,
    ];
    if (error.details) {
      bodyLines.push("", "Technical details:", error.details);
    }
    bodyLines.push(
      "",
      `URL: ${typeof window !== "undefined" ? window.location.href : ""}`,
      `Time: ${new Date().toISOString()}`,
    );
    const mailto =
      `mailto:${encodeURIComponent(supportEmail)}` +
      `?subject=${encodeURIComponent(subject)}` +
      `&body=${encodeURIComponent(bodyLines.join("\n"))}`;
    window.location.href = mailto;
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <div className="flex items-start gap-3">
            <div className="rounded-lg bg-destructive/10 p-2 mt-0.5">
              <AlertTriangle className="h-5 w-5 text-destructive" />
            </div>
            <div className="flex-1">
              <DialogTitle className="text-foreground">
                {error?.title ?? "Submission failed"}
              </DialogTitle>
              <DialogDescription className="text-muted-foreground mt-1">
                {error?.context ? `We couldn't complete: ${error.context}.` : "We couldn't complete your request."}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="rounded-lg border border-border bg-muted/40 p-3">
          <p className="text-sm text-foreground whitespace-pre-wrap break-words">
            {error?.message}
          </p>
        </div>

        {supportEmail && (
          <p className="text-xs text-muted-foreground">
            If this keeps happening, you can send a report to our support team and we'll look into it.
          </p>
        )}

        <DialogFooter className="gap-2 sm:gap-2">
          <Button variant="outline" onClick={onClose} className="border-border">
            Close
          </Button>
          {supportEmail && (
            <Button onClick={handleSendReport} className="gradient-primary text-primary-foreground gap-2">
              <Mail className="h-4 w-4" /> Send report to support
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
