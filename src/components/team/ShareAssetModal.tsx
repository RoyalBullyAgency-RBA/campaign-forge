import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/hooks/useTeam";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";
import { Share2, Users } from "lucide-react";

interface ShareAssetModalProps {
  resourceType: "avatar" | "campaign";
  resourceId: string;
  resourceName: string;
  isOpen?: boolean;
  onClose?: () => void;
  // Backwards-compat with previous signature used by list pages
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function ShareAssetModal({
  resourceType,
  resourceId,
  resourceName,
  isOpen,
  onClose,
  open,
  onOpenChange,
}: ShareAssetModalProps) {
  const { user } = useAuth();
  const { ownedTeamMembers } = useTeam();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [existingShareUserIds, setExistingShareUserIds] = useState<Set<string>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  // Support both prop styles
  const dialogOpen = isOpen ?? open ?? false;
  const handleOpenChange = (next: boolean) => {
    if (!next) {
      onClose?.();
      onOpenChange?.(false);
    } else {
      onOpenChange?.(true);
    }
  };

  const teammates = (ownedTeamMembers ?? []).filter((m: any) => m.user_id !== user?.id);

  useEffect(() => {
    if (!dialogOpen || !resourceId) return;
    (async () => {
      const { data } = await supabase
        .from("asset_shares")
        .select("shared_with")
        .eq("resource_type", resourceType)
        .eq("resource_id", resourceId);
      const ids = new Set((data ?? []).map((d: any) => d.shared_with));
      setExistingShareUserIds(ids);
      setSelected(new Set(ids));
    })();
  }, [dialogOpen, resourceId, resourceType]);

  const toggle = (uid: string, value: boolean) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (value) next.add(uid);
      else next.delete(uid);
      return next;
    });
  };

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      const toAdd = [...selected].filter((uid) => !existingShareUserIds.has(uid));
      const toRemove = [...existingShareUserIds].filter((uid) => !selected.has(uid));

      if (toAdd.length > 0) {
        const { error } = await supabase.from("asset_shares").insert(
          toAdd.map((uid) => ({
            shared_by: user.id,
            shared_with: uid,
            resource_type: resourceType,
            resource_id: resourceId,
          }))
        );
        if (error) throw error;
      }

      if (toRemove.length > 0) {
        const { error } = await supabase
          .from("asset_shares")
          .delete()
          .eq("resource_type", resourceType)
          .eq("resource_id", resourceId)
          .in("shared_with", toRemove);
        if (error) throw error;
      }

      toast.success("Sharing updated");
      handleOpenChange(false);
    } catch (err: any) {
      toast.error(err.message ?? "Failed to update sharing");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog open={dialogOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="bg-background border-border max-w-md">
        <DialogHeader>
          <DialogTitle className="text-foreground flex items-center gap-2">
            <Share2 className="h-4 w-4" /> Share {resourceName}
          </DialogTitle>
          <DialogDescription>
            Choose which team members can view this {resourceType}.
          </DialogDescription>
        </DialogHeader>

        {teammates.length === 0 ? (
          <div className="py-8 text-center text-sm text-muted-foreground flex flex-col items-center gap-2">
            <Users className="h-8 w-8 opacity-50" />
            <p>No teammates to share with yet.</p>
          </div>
        ) : (
          <div className="space-y-2 max-h-[320px] overflow-y-auto">
            {teammates.map((m: any) => {
              const profile = m.profile ?? {};
              const checked = selected.has(m.user_id);
              return (
                <div
                  key={m.user_id}
                  className="flex items-center gap-3 rounded-lg border border-border p-3"
                >
                  {profile.avatar_url ? (
                    <img
                      src={profile.avatar_url}
                      alt=""
                      className="h-8 w-8 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-xs text-primary font-semibold shrink-0">
                      {(profile.full_name ?? profile.email ?? "?").charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="text-sm text-foreground truncate">
                      {profile.full_name ?? profile.email ?? "Unknown"}
                    </p>
                    {profile.full_name && profile.email && (
                      <p className="text-xs text-muted-foreground truncate">{profile.email}</p>
                    )}
                  </div>
                  <Switch
                    checked={checked}
                    onCheckedChange={(v) => toggle(m.user_id, v)}
                  />
                </div>
              );
            })}
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="outline" onClick={() => handleOpenChange(false)} className="border-border">
            Cancel
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || teammates.length === 0}
            className="gradient-primary text-primary-foreground"
          >
            {submitting ? "Saving..." : "Done"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
