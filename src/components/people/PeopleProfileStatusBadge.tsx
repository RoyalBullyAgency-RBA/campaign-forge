import { Badge } from "@/components/ui/badge";
import { PROFILE_STATUS_LABELS, type ProfileStatus } from "@/lib/peopleProfilesApi";
import { cn } from "@/lib/utils";

const STYLES: Record<ProfileStatus, string> = {
  ready: "bg-primary/15 text-primary border-primary/30",
  update_available: "bg-amber-500/15 text-amber-400 border-amber-500/30",
  unavailable: "bg-muted text-muted-foreground border-border",
  connection_issue: "bg-destructive/15 text-destructive border-destructive/30",
};

export function PeopleProfileStatusBadge({ status }: { status: ProfileStatus }) {
  return (
    <Badge variant="outline" className={cn("rounded-full text-[11px]", STYLES[status])}>
      {PROFILE_STATUS_LABELS[status]}
    </Badge>
  );
}
