import ReactMarkdown from "react-markdown";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Save, User, Sparkles, FileText, ArrowRight, Loader2, AlertTriangle } from "lucide-react";

interface ChatMessageProps {
  role: "user" | "assistant";
  content: string;
  campaignId?: string;
  customAsset?: { id: string; label: string } | undefined;
  pending?: boolean | undefined;
  failed?: boolean | undefined;
  onSaveAsAsset?: (() => void) | undefined;
  isStreaming?: boolean;
}

function looksLikeJsonOrSynthetic(content: string): boolean {
  const t = (content ?? "").trim();
  if (!t) return false;
  if (t === "[asset]") return true;
  if (t.startsWith("[failed:") && t.endsWith("]")) return true;
  if (t.startsWith("{") && t.endsWith("}")) {
    try {
      const o = JSON.parse(t);
      return !!o && o.asset_type === "custom_asset";
    } catch {
      return false;
    }
  }
  return false;
}

export function ChatMessage({
  role,
  content,
  campaignId,
  customAsset,
  pending,
  failed,
  onSaveAsAsset,
  isStreaming,
}: ChatMessageProps) {
  const isUser = role === "user";

  // Strip any historical fenced ```json:custom-asset block from legacy assistant content
  const cleanedContent = isUser
    ? content
    : content.replace(/```json:custom-asset[\s\S]*?```/gi, "").trim();

  return (
    <div className={`flex gap-3 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="rounded-full bg-primary/10 p-2 h-8 w-8 flex items-center justify-center shrink-0 mt-1">
          <Sparkles className="h-4 w-4 text-primary" />
        </div>
      )}
      <div className={`max-w-[80%] space-y-2 ${isUser ? "order-first" : ""}`}>
        {isUser ? (
          <div className="rounded-xl px-4 py-3 bg-primary text-primary-foreground">
            <p className="text-sm whitespace-pre-wrap">{content}</p>
            {isStreaming && (
              <span className="inline-block w-2 h-4 bg-primary/50 animate-pulse ml-0.5" />
            )}
          </div>
        ) : (
          <div className={`rounded-xl ${customAsset ? "" : "px-4 py-3 glass-panel"}`}>
            {customAsset ? null : pending ? (
              <div className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{content || "Generating your asset…"}</span>
              </div>
            ) : failed ? (
              <div className="flex items-center gap-2 text-sm text-destructive">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span>{content || "I couldn't generate that asset. Please rephrase."}</span>
              </div>
            ) : looksLikeJsonOrSynthetic(cleanedContent) ? (
              <div className="text-xs italic text-muted-foreground">[asset response]</div>
            ) : (
              <div className="chat-prose max-w-none break-words">
                <ReactMarkdown>{cleanedContent}</ReactMarkdown>
                {isStreaming && (
                  <span className="inline-block w-2 h-4 bg-primary/50 animate-pulse ml-0.5" />
                )}
              </div>
            )}
          </div>
        )}

        {!isUser && customAsset && (
          <div className="flex items-center gap-2 rounded-full bg-primary/5 border border-primary/20 px-2.5 py-1 text-[11px] text-foreground w-fit">
            <FileText className="h-3 w-3 text-primary" />
            <span className="text-muted-foreground">Saved as Custom Asset ·</span>
            <span className="font-medium text-foreground truncate max-w-[200px]">{customAsset.label}</span>
            {campaignId && (
              <Link
                to={`/campaigns/${campaignId}/custom-assets/${customAsset.id}`}
                className="inline-flex items-center gap-0.5 text-primary hover:underline ml-1"
              >
                View <ArrowRight className="h-2.5 w-2.5" />
              </Link>
            )}
          </div>
        )}

        {!isUser && !isStreaming && !pending && !failed && !customAsset && content && !looksLikeJsonOrSynthetic(cleanedContent) && onSaveAsAsset && (
          <Button variant="ghost" size="sm" className="text-xs h-6 gap-1 text-muted-foreground hover:text-primary" onClick={onSaveAsAsset}>
            <Save className="h-3 w-3" /> Save as Asset
          </Button>
        )}
      </div>
      {isUser && (
        <div className="rounded-full bg-muted p-2 h-8 w-8 flex items-center justify-center shrink-0 mt-1">
          <User className="h-4 w-4 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
