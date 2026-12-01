import { Package, Megaphone, MoreVertical, Copy, Pencil, Trash2, DollarSign, Eye } from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";

interface ProductCardProps {
  product: {
    id: string;
    name: string;
    category: string | null;
    description: string;
    pricing: string | null;
    key_features: string[];
    created_at: string;
  };
  campaignCount: number;
  onClick: () => void;
  onEdit?: (() => void) | undefined;
  onDuplicate?: (() => void) | undefined;
  onDelete?: (() => void) | undefined;
  readOnly?: boolean | undefined;
}

export function ProductCard({ product, campaignCount, onClick, onEdit, onDuplicate, onDelete, readOnly = false }: ProductCardProps) {
  const features = (product.key_features ?? []);

  return (
    <div
      className="glass-panel rounded-xl p-4 hover:border-primary/30 transition-all cursor-pointer group"
      onClick={onClick}
    >
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="rounded-lg bg-info/10 p-2 shrink-0">
            <Package className="h-4 w-4 text-info" />
          </div>
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-foreground truncate">{product.name}</h3>
            {product.category && (
              <p className="text-xs text-muted-foreground">{product.category}</p>
            )}
          </div>
        </div>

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

      <p className="text-xs text-muted-foreground line-clamp-2 mb-3">{product.description}</p>

      {features.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-3">
          {features.slice(0, 3).map((f, i) => (
            <span key={i} className="inline-block text-[10px] rounded-md bg-info/10 text-info px-1.5 py-0.5">{f}</span>
          ))}
          {features.length > 3 && (
            <span className="text-[10px] text-muted-foreground">+{features.length - 3} more</span>
          )}
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Megaphone className="h-3 w-3" />
          {campaignCount} campaign{campaignCount !== 1 ? "s" : ""}
        </span>
        <div className="flex items-center gap-2">
          {readOnly && (
            <span className="inline-flex items-center gap-1 text-[10px] text-muted-foreground bg-muted/50 px-1.5 py-0.5 rounded">
              <Eye className="h-3 w-3" /> View Only
            </span>
          )}
          {product.pricing && (
            <span className="flex items-center gap-1">
              <DollarSign className="h-3 w-3" />
              {product.pricing}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}
