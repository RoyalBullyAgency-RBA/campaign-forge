import { Megaphone, MoreVertical, Copy, Pencil, Trash2, Archive, Users, Package, AlertTriangle, Share2, Eye } from "lucide-react";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { formatDistanceToNow } from "date-fns";

interface OwnerInfo {
  full_name: string | null;
  avatar_url: string | null;
}

interface CampaignCardProps {
  campaign: {
    id: string;
    name: string;
    status: string;
    created_at: string;
    channel_mix: string[];
    objective: string | null;
    hasErrors?: boolean;
    errorCount?: number;
  };
  avatarName?: string | undefined;
  productName?: string | undefined;
  assetCount: number;
  onClick: () => void;
  onEdit?: (() => void) | undefined;
  onDuplicate?: (() => void) | undefined;
  onArchive?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  onShare?: (() => void) | undefined;
  readOnly?: boolean | undefined;
  ownerInfo?: OwnerInfo | null | undefined;
}

export function CampaignCard({
  campaign,
  avatarName,
  productName,
  assetCount,
  onClick,
  onEdit,
  onDuplicate,
  onArchive,
  onDelete,
  onShare,
  readOnly = false,
  ownerInfo = null,
}: CampaignCardProps) {
  const channels = (campaign.channel_mix ?? []);

  return (
    <div className="glass-panel rounded-xl p-4 hover:border-primary/30 transition-all cursor-pointer group relative" onClick={onClick}>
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
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="rounded-lg bg-primary/10 p-2 shrink-0">
            <Megaphone className="h-4 w-4 text-primary" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate">{campaign.name}</h3>
            <p className="text-[10px] text-muted-foreground">{formatDistanceToNow(new Date(campaign.created_at), { addSuffix: true })}</p>
          </div>
        </div>
        <div className="flex items-center gap-1.5">
          <StatusBadge status={campaign.status} />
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
          {!readOnly && (onEdit || onDuplicate || onArchive || onDelete) && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild onClick={(e) => { e.stopPropagation(); }}>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground opacity-0 group-hover:opacity-100">
                  <MoreVertical className="h-3.5 w-3.5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="bg-card border-border">
                {onEdit && <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onEdit(); }}><Pencil className="h-3.5 w-3.5 mr-2" /> Edit</DropdownMenuItem>}
                {onDuplicate && <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onDuplicate(); }}><Copy className="h-3.5 w-3.5 mr-2" /> Duplicate</DropdownMenuItem>}
                {onArchive && <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onArchive(); }}><Archive className="h-3.5 w-3.5 mr-2" /> Archive</DropdownMenuItem>}
                {onDelete && <DropdownMenuItem onClick={(e) => { e.stopPropagation(); onDelete(); }} className="text-destructive focus:text-destructive"><Trash2 className="h-3.5 w-3.5 mr-2" /> Delete</DropdownMenuItem>}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </div>

      {campaign.objective && <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{campaign.objective}</p>}

      <div className="flex items-center gap-3 text-xs text-muted-foreground mb-3">
        {avatarName && <span className="flex items-center gap-1"><Users className="h-3 w-3" /> {avatarName}</span>}
        {productName && <span className="flex items-center gap-1"><Package className="h-3 w-3" /> {productName}</span>}
      </div>

      {channels.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {channels.slice(0, 3).map((ch, i) => (
            <span key={i} className="inline-block text-[10px] rounded-md bg-primary/10 text-primary px-1.5 py-0.5">{ch}</span>
          ))}
          {channels.length > 3 && <span className="text-[10px] text-muted-foreground">+{channels.length - 3}</span>}
        </div>
      )}

      <div className="mt-3 pt-2 border-t border-border/50 flex items-center justify-between gap-3 text-xs text-muted-foreground">
        <span>{assetCount} asset{assetCount !== 1 ? "s" : ""}</span>
        <div className="flex items-center gap-2">
          {readOnly && (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">
              <Eye className="h-3 w-3" /> View Only
            </span>
          )}
          {campaign.hasErrors ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-destructive">
              <AlertTriangle className="h-3 w-3" />
              {campaign.errorCount ?? 1} issue{(campaign.errorCount ?? 1) !== 1 ? "s" : ""}
            </span>
          ) : null}
        </div>
      </div>
    </div>
  );
}
