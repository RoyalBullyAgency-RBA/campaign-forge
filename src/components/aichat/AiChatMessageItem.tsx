// One message in the standalone AI Chat panel.

import ReactMarkdown from "react-markdown";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Sparkles, User, Loader2, AlertTriangle, Copy, Check, ChevronDown } from "lucide-react";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import type { AiChatMessage, AiChatMessageImage } from "@/lib/aiChatApi";
import { AiChatImageGrid } from "./AiChatImageGrid";
import { SaveAsAssetAction } from "./SaveAsAssetAction";
import { StructuredAssetView } from "./StructuredAssetView";

function CopyAction({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="ghost"
      size="sm"
      className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground hover:text-primary"
      aria-label="Copy message"
      onClick={async () => {
        await navigator.clipboard.writeText(text);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      }}
    >
      {copied ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}

function StructuredDetails({ content }: { content: unknown }) {
  const [open, setOpen] = useState(false);
  return (
    <Collapsible open={open} onOpenChange={setOpen}>
      <CollapsibleTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 gap-1 px-1.5 text-[11px] text-muted-foreground">
          <ChevronDown className={`h-3 w-3 transition-transform ${open ? "rotate-180" : ""}`} />
          {open ? "Hide" : "Show"} structured data
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <pre className="mt-1 max-h-64 overflow-auto rounded-md bg-muted/50 p-2 text-[10px] text-muted-foreground">
          {JSON.stringify(content, null, 2)}
        </pre>
      </CollapsibleContent>
    </Collapsible>
  );
}

export function AiChatMessageItem({
  message,
  images,
  streamingText,
  savedAsset,
}: {
  message: AiChatMessage;
  images: AiChatMessageImage[];
  streamingText?: string;
  savedAsset?: { id: string; title: string } | null;
}) {
  const isUser = message.role === "user";
  const isAsset = message.message_kind === "asset";
  const status = message.generation_status;
  const body = streamingText && streamingText.length > 0 ? streamingText : message.content;
  // Only completed, well-formed structured asset outputs can become Standalone Assets.
  const isSavable =
    !isUser &&
    isAsset &&
    status === "completed" &&
    !!message.asset_type &&
    !!message.structured_content &&
    typeof message.structured_content === "object" &&
    !Array.isArray(message.structured_content);
  // Structured payloads get the card-based renderer; everything else falls back to markdown.
  const hasStructured =
    !!message.structured_content &&
    typeof message.structured_content === "object" &&
    !Array.isArray(message.structured_content);


  return (
    <div className={`flex gap-2.5 ${isUser ? "justify-end" : "justify-start"}`}>
      {!isUser && (
        <div className="mt-1 h-7 w-7 shrink-0 rounded-full bg-primary/10 flex items-center justify-center">
          <Sparkles className="h-3.5 w-3.5 text-primary" />
        </div>
      )}

      <div className={`min-w-0 max-w-[85%] space-y-1.5 ${isUser ? "order-first" : ""}`}>
        {isUser ? (
          <div className="rounded-xl bg-primary px-3 py-2 text-primary-foreground">
            <p className="whitespace-pre-wrap break-words text-sm">{message.content}</p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card/60 px-3 py-2">
            {isAsset && message.asset_type && (
              <Badge variant="secondary" className="mb-1.5 text-[10px]">
                {ASSET_TYPE_LABELS[message.asset_type] ?? message.asset_type}
              </Badge>
            )}

            {status === "pending" || status === "generating" ? (
              <div
                className="flex items-center gap-2 text-sm text-muted-foreground"
                role="status"
                aria-live="polite"
              >
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{body?.trim() ? body : isAsset ? "Generating your deliverable…" : "Thinking…"}</span>
              </div>
            ) : status === "failed" ? (
              <div className="flex items-start gap-2 text-sm text-destructive" role="status">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>{message.error_message || body || "Generation failed. Please try again."}</span>
              </div>
            ) : isAsset && status === "completed" && hasStructured ? (
              <StructuredAssetView content={message.structured_content} />
            ) : (
              <div className="chat-prose max-w-none break-words">
                <ReactMarkdown>{body || ""}</ReactMarkdown>
              </div>
            )}

            {isAsset && status === "completed" && message.structured_content && (
              <StructuredDetails content={message.structured_content} />
            )}
          </div>
        )}

        {!isUser && images.length > 0 && <AiChatImageGrid messageId={message.id} images={images} />}

        <div className="flex flex-wrap items-center gap-1">
          {!isUser && status === "completed" && !!body && <CopyAction text={body} />}
          {isSavable && (
            <SaveAsAssetAction
              message={message}
              images={images}
              savedAsset={savedAsset ?? null}
            />
          )}
        </div>
      </div>


      {isUser && (
        <div className="mt-1 h-7 w-7 shrink-0 rounded-full bg-muted flex items-center justify-center">
          <User className="h-3.5 w-3.5 text-muted-foreground" />
        </div>
      )}
    </div>
  );
}
