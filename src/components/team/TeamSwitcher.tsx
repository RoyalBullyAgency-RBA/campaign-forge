import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useTeam } from "@/hooks/useTeam";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { User, Users, ChevronDown, Check, Plus, Settings } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

export function TeamSwitcher() {
  const navigate = useNavigate();
  const { activeTeamId, setActiveTeam } = useAuth();
  const { ownedTeam, memberTeams } = useTeam();

  const activeOwned = ownedTeam && ownedTeam.id === activeTeamId ? ownedTeam : null;
  const activeMember = memberTeams.find((t) => t.id === activeTeamId) ?? null;
  const isPersonal = activeTeamId === null;

  const handleSelect = async (teamId: string | null, label: string) => {
    try {
      await setActiveTeam(teamId);
      toast.success(`Switched to ${label}`);
    } catch (err: any) {
      toast.error(err.message ?? "Failed to switch team");
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          className="w-full flex items-center gap-2 rounded-lg glass-panel px-3 py-2 text-left hover:bg-sidebar-accent/40 transition-colors"
        >
          {activeOwned || activeMember ? (
            <Users className="h-4 w-4 text-primary shrink-0" />
          ) : (
            <User className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <span className="text-sm font-medium text-foreground truncate flex-1">
            {isPersonal ? "Personal" : activeOwned?.name ?? activeMember?.name ?? "Loading workspace…"}
          </span>
          {activeOwned && (
            <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 rounded-full">
              Owner
            </Badge>
          )}
          {activeMember && (
            <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 rounded-full">
              Member
            </Badge>
          )}
          <ChevronDown className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-[220px] bg-popover border-border">
        <DropdownMenuItem
          onClick={() => handleSelect(null, "Personal")}
          className="gap-2 cursor-pointer"
        >
          <User className="h-4 w-4" />
          <span className="flex-1">Personal</span>
          {activeTeamId === null && <Check className="h-3.5 w-3.5" />}
        </DropdownMenuItem>

        {ownedTeam && (
          <DropdownMenuItem
            onClick={() => handleSelect(ownedTeam.id, ownedTeam.name)}
            className="gap-2 cursor-pointer"
          >
            <Users className="h-4 w-4" />
            <span className="flex-1 truncate">{ownedTeam.name}</span>
            <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 rounded-full">
              Owner
            </Badge>
            {activeTeamId === ownedTeam.id && <Check className="h-3.5 w-3.5" />}
          </DropdownMenuItem>
        )}

        {memberTeams.map((t) => (
          <DropdownMenuItem
            key={t.id}
            onClick={() => handleSelect(t.id, t.name)}
            className="gap-2 cursor-pointer"
          >
            <Users className="h-4 w-4" />
            <span className="flex-1 truncate">{t.name}</span>
            <Badge variant="secondary" className="text-[9px] px-1.5 py-0 h-4 rounded-full">
              Member
            </Badge>
            {activeTeamId === t.id && <Check className="h-3.5 w-3.5" />}
          </DropdownMenuItem>
        ))}

        <DropdownMenuSeparator />

        {ownedTeam ? (
          <DropdownMenuItem onClick={() => navigate("/team")} className="gap-2 cursor-pointer">
            <Settings className="h-4 w-4" />
            <span>Manage Team</span>
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onClick={() => navigate("/team")} className="gap-2 cursor-pointer">
            <Plus className="h-4 w-4" />
            <span>Create a Team</span>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
