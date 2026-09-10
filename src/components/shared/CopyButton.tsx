import { useState } from "react";
import { Copy, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface CopyButtonProps {
  /** The text to copy. If a function, it is called when the user clicks. */
  getText: () => string | null | undefined;
  /** Variant for full button display. Defaults to "outline". */
  variant?: "outline" | "ghost";
  /** Size variant. Defaults to "sm". */
  size?: "sm" | "icon";
  /** Optional label override (only shown when size !== "icon"). Defaults to "Copy". */
  label?: string;
  className?: string;
}

export function CopyButton({ getText, variant = "outline", size = "sm", label = "Copy", className }: CopyButtonProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    const text = getText();
    if (!text) {
      toast.error("Nothing to copy");
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  if (size === "icon") {
    return (
      <Button
        type="button"
        variant={variant}
        size="icon"
        onClick={handleCopy}
        aria-label={copied ? "Copied" : "Copy to clipboard"}
        className={cn("h-7 w-7 border-border", className)}
      >
        {copied ? <CheckCheck className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant={variant}
      size="sm"
      onClick={handleCopy}
      className={cn("border-border gap-1.5", className)}
    >
      {copied ? <CheckCheck className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
      {copied ? "Copied!" : label}
    </Button>
  );
}
