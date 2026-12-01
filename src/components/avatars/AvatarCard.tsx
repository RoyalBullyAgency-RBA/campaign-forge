import { UserCircle, Megaphone, MoreVertical, Copy, Pencil, Trash2, Share2, Eye } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

interface OwnerInfo {
  full_name: string | null;
  avatar_url: string | null;
}

interface AvatarCardProps {
  avatar: {
    id: string;
    name: string;
    industry: string | null;
    audience_type: string | null;
    pain_points: string[];
    created_at: string;
  };
  campaignCount: number;
  onClick: () => void;
  onEdit?: (() => void) | undefined;
  onDuplicate?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  readOnly?: boolean | undefined;
  ownerInfo?: OwnerInfo | null | undefined;
}

export function AvatarCard({
  avatar,
  campaignCount,
  onClick,
  onEdit,
  onDuplicate,
  onDelete,
  onShare,
  readOnly = false,
  ownerInfo = null,
}: AvatarCardProps) {
  return (
    <div
      className="glass-panel rounded-xl p-4 hover:border-primary/30 transition-all cursor-pointer group relative"
      onClick={onClick}
    >
      {ownerInfo && (
        <div className="absolute top-2 left-2 flex items-center gap-1.5 rounded-full bg-background/80 backdrop-blur px-2 py-0.5 border border-border">
          {ownerInfo.avatar_url ? (
            <img src={ownerInfo.avatar_url} alt="" className="h-4 w-4 rounded-full object-cover" />
          ) : (
            <div className="h-4 w-4 rounded-full bg-primary/20 flex items-center justify-center text-[8px] text-primary font-semibold">
              {(ownerInfo.full_name ?? "?").charAt(0).toUpperCase()}
            </div>
          )}
          <span className="text-[10px] text-muted-foreground truncate max-w-[100px]">
            {ownerInfo.full_name ?? "Member"}
          </span>
        </div>
      )}
      <div className={`flex items-start justify-between mb-3 ${ownerInfo ? "mt-5" : ""}`}>
        <div className="flex items-center gap-2.5">
          <div className="rounded-lg bg-primary/10 p-2">
            <UserCircle className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate">{avatar.name}</h3>
            {avatar.industry && (
              <p className="text-xs text-muted-foreground">{avatar.industry}</p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1">
          {onShare && !readOnly && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100"
              onClick={(e) => { e.stopPropagation(); onShare(); }}
              title="Share with team"
            >
              <Share2 className="h-3.5 w-3.5" />
            </Button>
          )}
          {!readOnly && (onEdit || onDuplicate || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => { e.stopPropagation(); }}>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100">
                  <MoreVertical className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-card border-border">
                {onEdit && (
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onEdit(); }}>
                    <Pencil className="h-3.5 w-3.5 mr-2" /> Edit
                  </DropdownMenuItem>
                )}
                {onDuplicate && (
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onDuplicate(); }}>
                    <Copy className="h-3.5 w-3.5 mr-2" /> Duplicate
                  </DropdownMenuItem>
                )}
                {onDelete && (
                  <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onDelete(); }} className="text-destructive focus:text-destructive">
                    <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                  </DropdownMenuItem>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {avatar.audience_type && (
        <span className="inline-block text-[10px] font-medium rounded-md bg-muted px-2 py-0.5 text-muted-foreground mb-2">
          {avatar.audience_type}
        </span>
      )}

      {avatar.pain_points && avatar.pain_points.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {avatar.pain_points.slice(0, 3).map((p, i) => (
            <span key={i} className="inline-block text-[10px] rounded-md bg-primary/10 text-primary px-1.5 py-0.5">
              {p}
            </span>
          ))}
          {avatar.pain_points.length > 3 && (
            <span className="text-[10px] text-muted-foreground">+{avatar.pain_points.length - 3} more</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
        <div className="flex items-center gap-1.5">
          <Megaphone className="h-3 w-3" />
          <span>{campaignCount} campaign{campaignCount !== 1 ? "s" : ""}</span>
        </div>
        {readOnly && (
          <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">
            <Eye className="h-3 w-3" /> View Only
          </span>
        )}
      </div>
    </div>
  );
}
