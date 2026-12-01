import { cn } from "@/lib/utils";

const statusStyles: Record<string, { bg: string; text: string; dot: string }> = {
  draft: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  queued: { bg: "bg-warning/10", text: "text-warning", dot: "bg-warning" },
  generating: { bg: "bg-info/10", text: "text-info", dot: "bg-info animate-pulse-glow" },
  regenerating: { bg: "bg-info/10", text: "text-info", dot: "bg-info animate-pulse-glow" },
  running: { bg: "bg-info/10", text: "text-info", dot: "bg-info animate-pulse-glow" },
  completed: { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  succeeded: { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  failed: { bg: "bg-destructive/10", text: "text-destructive", dot: "bg-destructive" },
  dead_letter: { bg: "bg-destructive/10", text: "text-destructive", dot: "bg-destructive" },
  archived: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  ready: { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  building: { bg: "bg-info/10", text: "text-info", dot: "bg-info animate-pulse-glow" },
  not_ready: { bg: "bg-muted", text: "text-muted-foreground", dot: "bg-muted-foreground" },
  sent: { bg: "bg-success/10", text: "text-success", dot: "bg-success" },
  sending: { bg: "bg-info/10", text: "text-info", dot: "bg-info animate-pulse-glow" },
};

interface StatusBadgeProps {
  status: string;
  className?: string;
}

export function StatusBadge({ status, className }: StatusBadgeProps) {
  const safeStatus = status ?? "draft";
  const style = statusStyles[safeStatus] ?? statusStyles["draft"];
  const label = safeStatus.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium",
        style.bg,
        style.text,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", style.dot)} />
      {label}
    </span>
  );
}
