// Composer for the standalone AI Chat panel: message input, response mode,
// asset type, and reference-file attachments.

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Paperclip, SendHorizonal, X, Loader2, FileText, AlertTriangle, Check } from "lucide-react";
import {
  AI_CHAT_ACCEPTED_FILE_TYPES,
  AI_CHAT_ATTACHMENTS_MAX,
  AI_CHAT_MESSAGE_MAX_CHARS,
  CANONICAL_ASSET_TYPES,
  type AiChatAttachment,
  type CanonicalAssetType,
} from "@/lib/aiChatApi";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import type { AiChatMode } from "@/contexts/AiChatPanelContext";

export function AiChatComposer({
  mode,
  onModeChange,
  assetType,
  onAssetTypeChange,
  attachments,
  onAttach,
  onRemoveAttachment,
  isUploading,
  isBusy,
  onSend,
}: {
  mode: AiChatMode;
  onModeChange: (mode: AiChatMode) => void;
  assetType: CanonicalAssetType;
  onAssetTypeChange: (type: CanonicalAssetType) => void;
  attachments: AiChatAttachment[];
  onAttach: (files: FileList) => void;
  onRemoveAttachment: (attachment: AiChatAttachment) => void;
  isUploading: boolean;
  isBusy: boolean;
  onSend: (message: string, attachmentIds: string[]) => void;
}) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!isBusy) textareaRef.current?.focus();
  }, [isBusy]);

  const tooLong = value.length > AI_CHAT_MESSAGE_MAX_CHARS;
  const canSend = value.trim().length > 0 && !tooLong && !isBusy;

  const submit = () => {
    if (!canSend) return;
    onSend(
      value.trim(),
      attachments.filter((a) => a.extraction_status !== "failed").map((a) => a.id),
    );
    setValue("");
  };

  return (
    <div className="space-y-2 border-t border-border bg-background/95 p-3">
      {attachments.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {attachments.map((attachment) => (
            <Badge key={attachment.id} variant="outline" className="max-w-[190px] gap-1 py-1 text-[11px]">
              {attachment.extraction_status === "pending" ? (
                <Loader2 className="h-3 w-3 shrink-0 animate-spin" />
              ) : attachment.extraction_status === "failed" ? (
                <AlertTriangle className="h-3 w-3 shrink-0 text-destructive" />
              ) : (
                <Check className="h-3 w-3 shrink-0 text-primary" />
              )}
              <FileText className="h-3 w-3 shrink-0" />
              <span className="truncate">{attachment.file_name}</span>
              <button
                type="button"
                aria-label={`Remove ${attachment.file_name}`}
                onClick={() => onRemoveAttachment(attachment)}
                className="shrink-0 text-muted-foreground hover:text-destructive"
              >
                <X className="h-3 w-3" />
              </button>
            </Badge>
          ))}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Select value={mode} onValueChange={(v) => onModeChange(v as AiChatMode)}>
          <SelectTrigger className="h-8 w-[124px] text-xs" aria-label="Response mode">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">Auto</SelectItem>
            <SelectItem value="text">Chat reply</SelectItem>
            <SelectItem value="asset">Create asset</SelectItem>
          </SelectContent>
        </Select>

        {mode === "asset" && (
          <Select value={assetType} onValueChange={(v) => onAssetTypeChange(v as CanonicalAssetType)}>
            <SelectTrigger className="h-8 w-[170px] text-xs" aria-label="Asset type">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {CANONICAL_ASSET_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {ASSET_TYPE_LABELS[type] ?? type}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <Button
          type="button"
          variant="outline"
          size="sm"
          className="h-8 gap-1 text-xs"
          disabled={isUploading || attachments.length >= AI_CHAT_ATTACHMENTS_MAX}
          onClick={() => fileRef.current?.click()}
        >
          {isUploading ? <Loader2 className="h-3 w-3 animate-spin" /> : <Paperclip className="h-3 w-3" />}
          Attach
        </Button>
        <input
          ref={fileRef}
          type="file"
          multiple
          className="hidden"
          accept={AI_CHAT_ACCEPTED_FILE_TYPES}
          onChange={(e) => {
            if (e.target.files?.length) onAttach(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      <div className="flex items-end gap-2">
        <Textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              submit();
            }
          }}
          rows={2}
          aria-label="Message"
          placeholder="Ask anything, or describe the asset you need…"
          className="max-h-40 min-h-[56px] resize-none text-sm"
        />
        <Button
          type="button"
          size="icon"
          className="h-9 w-9 shrink-0"
          aria-label="Send message"
          disabled={!canSend}
          onClick={submit}
        >
          {isBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <SendHorizonal className="h-4 w-4" />}
        </Button>
      </div>

      <div className="flex items-center justify-between text-[10px] text-muted-foreground">
        <span>Enter to send · Shift+Enter for a new line</span>
        <span className={tooLong ? "text-destructive" : ""}>
          {value.length}/{AI_CHAT_MESSAGE_MAX_CHARS}
        </span>
      </div>
    </div>
  );
}
