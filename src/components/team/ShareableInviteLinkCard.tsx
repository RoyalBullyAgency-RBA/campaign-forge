import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Link2, Copy, RefreshCw, Loader2 } from "lucide-react";
import { toast } from "sonner";

interface Props {
  teamId: string;
}

export function ShareableInviteLinkCard({ teamId }: Props) {
  const queryClient = useQueryClient();
  const [copied, setCopied] = useState(false);

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ["team-invite-link", teamId],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke("create-team-invite-link", {
        body: { team_id: teamId },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      return data as { invite_url: string; token: string };
    },
    staleTime: 1000 * 60 * 10,
  });

  const regenerate = useMutation({
    mutationFn: async () => {
      // Cancel any existing generic invites for this team
      await supabase
        .from("team_invitations")
        .update({ status: "cancelled" })
        .eq("team_id", teamId)
        .is("email", null)
        .eq("status", "pending");

      const { data, error } = await supabase.functions.invoke("create-team-invite-link", {
        body: { team_id: teamId },
      });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      return data as { invite_url: string; token: string };
    },
    onSuccess: (newData) => {
      queryClient.setQueryData(["team-invite-link", teamId], newData);
      toast.success("New invite link generated. The old one no longer works.");
    },
    onError: (err: any) => toast.error(err.message ?? "Could not regenerate link"),
  });

  const copyLink = async () => {
    if (!data?.invite_url) return;
    try {
      await navigator.clipboard.writeText(data.invite_url);
      setCopied(true);
      toast.success("Invite link copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy link");
    }
  };

  return (
    <div className="glass-panel rounded-xl p-5 space-y-3">
      <div className="flex items-center gap-2">
        <div className="rounded-lg bg-primary/10 p-1.5">
          <Link2 className="h-4 w-4 text-primary" />
        </div>
        <div className="flex-1">
          <h2 className="text-sm font-semibold text-foreground">Shareable invite link</h2>
          <p className="text-xs text-muted-foreground">
            Anyone with this link can join your team. Share it directly or have them paste it under "I have an invite link".
          </p>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Input
          readOnly
          value={isLoading ? "Generating link..." : (data?.invite_url ?? "")}
          className="bg-muted/40 border-border font-mono text-xs"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={copyLink}
          disabled={isLoading || !data?.invite_url}
          className="gap-1.5 shrink-0"
        >
          <Copy className="h-3.5 w-3.5" />
          {copied ? "Copied" : "Copy"}
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => regenerate.mutate()}
          disabled={regenerate.isPending || isFetching}
          className="gap-1.5 shrink-0 text-muted-foreground hover:text-foreground"
          title="Regenerate link (invalidates the previous one)"
        >
          {regenerate.isPending ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <RefreshCw className="h-3.5 w-3.5" />
          )}
          Regenerate
        </Button>
      </div>
    </div>
  );
}
