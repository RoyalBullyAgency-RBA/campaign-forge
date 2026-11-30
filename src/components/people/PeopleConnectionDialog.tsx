import { useEffect, useRef, useState } from "react";
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

interface Props {
  open: boolean;
  mode: "connect" | "rotate";
  submitting: boolean;
  error?: string | null;
  onOpenChange: (open: boolean) => void;
  onSubmit: (credential: string) => Promise<void> | void;
}

/**
 * The People Cloner token is held only in component state for the lifetime of a
 * single request. It is never written to localStorage, sessionStorage, or the
 * query cache, and it is wiped as soon as the request settles.
 */
export function PeopleConnectionDialog({
  open, mode, submitting, error, onOpenChange, onSubmit,
}: Props) {
  const [credential, setCredential] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) setCredential("");
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = credential.trim();
    if (!value) return;
    try {
      await onSubmit(value);
    } finally {
      setCredential("");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!submitting) onOpenChange(next); }}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {mode === "connect" ? "Connect People Cloner" : "Replace People Cloner token"}
          </DialogTitle>
          <DialogDescription>
            Create the token in People Cloner under Integrations, then paste it here. You can
            revoke it at any time from the same page in People Cloner.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="people-cloner-token">Integration token</Label>
            <Input
              id="people-cloner-token"
              ref={inputRef}
              type="password"
              autoComplete="off"
              spellCheck={false}
              placeholder="pc_live_..."
              value={credential}
              onChange={(e) => { setCredential(e.target.value); }}
              aria-describedby="people-cloner-token-help"
            />
            <p id="people-cloner-token-help" className="text-xs text-muted-foreground">
              The token is stored encrypted on the server and is never shown again. Only a short
              prefix is displayed so you can tell tokens apart.
            </p>
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">{error}</p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => { onOpenChange(false); }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={submitting || !credential.trim()}>
              {submitting && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {mode === "connect" ? "Connect and sync" : "Save token"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
