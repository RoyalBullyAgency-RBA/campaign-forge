import { Sparkle } from "lucide-react";
import { APP_NAME } from "@/lib/brand";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: { tile: "h-7 w-7 rounded-md", icon: "h-3.5 w-3.5", text: "text-sm" },
  md: { tile: "h-8 w-8 rounded-lg", icon: "h-4 w-4", text: "text-base" },
  lg: { tile: "h-11 w-11 rounded-xl", icon: "h-5 w-5", text: "text-xl" },
} as const;

interface WordmarkProps {
  size?: keyof typeof SIZES;
  /** Show only the icon tile, e.g. in the collapsed sidebar. */
  iconOnly?: boolean;
  /** Stack the icon above the name, for centred auth screens. */
  stacked?: boolean;
  className?: string;
}

export function Wordmark({ size = "md", iconOnly = false, stacked = false, className }: WordmarkProps) {
  const s = SIZES[size];
  return (
    <span
      className={cn("inline-flex items-center shrink-0", stacked ? "flex-col gap-3" : "gap-2.5", className)}
      aria-label={iconOnly ? APP_NAME : undefined}
    >
      <span className={cn("flex items-center justify-center bg-primary text-primary-foreground shrink-0", s.tile)}>
        <Sparkle className={s.icon} aria-hidden="true" />
      </span>
      {!iconOnly && (
        <span className={cn("font-semibold tracking-tight text-foreground whitespace-nowrap", s.text)}>{APP_NAME}</span>
      )}
    </span>
  );
}
