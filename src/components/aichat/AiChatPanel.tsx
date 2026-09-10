// Standalone AI Chat panel: right-side drawer on desktop, full screen on mobile.
// Mounted once in the authenticated shell so it survives route changes.

import { useEffect, useMemo, useRef, useState } from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Plus, History, ChevronDown, Loader2, Sparkles, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useAiChatPanel } from "@/contexts/AiChatPanelContext";
import {
  useAiChatAttachments,
  useAiChatContextOptions,
  useAiChatConversations,
  useAiChatImages,
  useAiChatMessages,
  useAttachmentMutations,
  useConversationMutations,
  useSavedAssetsForMessages,
} from "@/hooks/useAiChat";
import {
  AI_CHAT_MESSAGE_PAGE_SIZE,
  createConversation,
  updateConversationContext,
  type CanonicalAssetType,
} from "@/lib/aiChatApi";
import { useAuth } from "@/contexts/AuthContext";
import { AiChatMessageItem } from "./AiChatMessageItem";
import { AiChatConversationList } from "./AiChatConversationList";
import { AiChatComposer } from "./AiChatComposer";

const NONE = "__none__";

export function AiChatPanel() {
  const { user } = useAuth();
  const { isOpen, close, conversationId, setConversationId, startNewConversation, stream, isBusy, send, pendingUserMessage } =
    useAiChatPanel();

  const [historyOpen, setHistoryOpen] = useState(false);
  const [limit, setLimit] = useState(AI_CHAT_MESSAGE_PAGE_SIZE);
  const [mode, setMode] = useState<"auto" | "text" | "asset">("auto");
  const [assetType, setAssetType] = useState<CanonicalAssetType>("ad_copy");
  const [avatarId, setAvatarId] = useState<string | null>(null);
  const [productId, setProductId] = useState<string | null>(null);
  const [brandKitId, setBrandKitId] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  const conversations = useAiChatConversations(isOpen);
  const messagesQuery = useAiChatMessages(conversationId, limit, isOpen);
  const messages = messagesQuery.data?.messages ?? [];
  const assistantIds = useMemo(
    () => messages.filter((m) => m.role === "assistant").map((m) => m.id),
    [messages],
  );
  const imagesQuery = useAiChatImages(assistantIds, isOpen);
  const savedAssetsQuery = useSavedAssetsForMessages(assistantIds, isOpen);
  const savedAssetByMessage = useMemo(() => {
    const map = new Map<string, { id: string; title: string }>();
    for (const asset of savedAssetsQuery.data ?? []) {
      if (asset.source_message_id) {
        map.set(asset.source_message_id, { id: asset.id, title: asset.title });
      }
    }
    return map;
  }, [savedAssetsQuery.data]);
  const attachmentsQuery = useAiChatAttachments(conversationId, isOpen);
  const attachments = attachmentsQuery.data ?? [];
  const { avatars, products, brandKits } = useAiChatContextOptions(isOpen);
  const { rename, remove } = useConversationMutations();
  const attachmentMutations = useAttachmentMutations(conversationId);

  // Reflect the stored context of whichever conversation is active.
  useEffect(() => {
    if (!conversationId) return;
    const conversation = conversations.data?.find((c) => c.id === conversationId);
    if (!conversation) return;
    setAvatarId(conversation.selected_avatar_id);
    setProductId(conversation.selected_product_id);
    setBrandKitId(conversation.selected_brand_kit_id);
  }, [conversationId, conversations.data]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages.length, stream.text, isOpen]);

  const persistContext = async (patch: Parameters<typeof updateConversationContext>[1]) => {
    if (!conversationId) return;
    try {
      await updateConversationContext(conversationId, patch);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not update chat context");
    }
  };

  const handleAttach = async (files: FileList) => {
    let target = conversationId;
    try {
      if (!target) {
        const conversation = await createConversation(user!.id, "New chat");
        target = conversation.id;
        setConversationId(conversation.id);
        conversations.refetch();
      }
      for (const file of Array.from(files)) {
        await attachmentMutations.upload.mutateAsync({ file, conversationId: target });
      }
      toast.success("Reference file uploaded");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Upload failed");
    }
  };

  const streamingAssistantVisible =
    !!stream.assistantMessageId && messages.some((m) => m.id === stream.assistantMessageId);

  return (
    <Sheet open={isOpen} onOpenChange={(open) => !open && close()}>
      <SheetContent
        side="right"
        className="flex w-full flex-col gap-0 p-0 sm:max-w-md lg:max-w-lg"
        aria-label="AI Chat"
      >
        <SheetHeader className="space-y-2 border-b border-border p-3 text-left">
          <div className="flex items-center justify-between gap-2 pr-8">
            <SheetTitle className="flex items-center gap-2 text-base">
              <Sparkles className="h-4 w-4 text-primary" />
              AI Chat
            </SheetTitle>
            <Button
              variant="outline"
              size="sm"
              className="h-7 gap-1 text-xs"
              onClick={() => {
                startNewConversation();
                setLimit(AI_CHAT_MESSAGE_PAGE_SIZE);
                setAvatarId(null);
                setProductId(null);
                setBrandKitId(null);
              }}
            >
              <Plus className="h-3 w-3" /> New chat
            </Button>
          </div>
          <SheetDescription className="sr-only">
            Chat with AI and generate standalone marketing assets.
          </SheetDescription>

          <Collapsible open={historyOpen} onOpenChange={setHistoryOpen}>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="h-7 gap-1 px-1.5 text-xs text-muted-foreground">
                <History className="h-3 w-3" />
                Conversations
                <ChevronDown className={`h-3 w-3 transition-transform ${historyOpen ? "rotate-180" : ""}`} />
              </Button>
            </CollapsibleTrigger>
            <CollapsibleContent>
              <AiChatConversationList
                conversations={conversations.data ?? []}
                isLoading={conversations.isLoading}
                activeId={conversationId}
                onSelect={(id) => {
                  setConversationId(id);
                  setLimit(AI_CHAT_MESSAGE_PAGE_SIZE);
                  setHistoryOpen(false);
                }}
                onRename={(id, title) => rename.mutate({ id, title })}
                onDelete={(id) => {
                  remove.mutate(id, {
                    onSuccess: () => {
                      if (id === conversationId) startNewConversation();
                      toast.success("Conversation deleted");
                    },
                    onError: (e) =>
                      toast.error(e instanceof Error ? e.message : "Could not delete conversation"),
                  });
                }}
              />
            </CollapsibleContent>
          </Collapsible>

          <div className="grid grid-cols-3 gap-1.5">
            <Select
              value={avatarId ?? NONE}
              onValueChange={(v) => {
                const next = v === NONE ? null : v;
                setAvatarId(next);
                persistContext({ avatar_id: next });
              }}
            >
              <SelectTrigger className="h-7 text-[11px]" aria-label="Avatar context">
                <SelectValue placeholder="Avatar" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No avatar</SelectItem>
                {avatars.map((a) => (
                  <SelectItem key={a.id} value={a.id}>
                    {a.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={productId ?? NONE}
              onValueChange={(v) => {
                const next = v === NONE ? null : v;
                setProductId(next);
                persistContext({ product_id: next });
              }}
            >
              <SelectTrigger className="h-7 text-[11px]" aria-label="Product context">
                <SelectValue placeholder="Product" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No product</SelectItem>
                {products.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={brandKitId ?? NONE}
              onValueChange={(v) => {
                const next = v === NONE ? null : v;
                setBrandKitId(next);
                persistContext({ brand_kit_id: next });
              }}
            >
              <SelectTrigger className="h-7 text-[11px]" aria-label="Brand kit context">
                <SelectValue placeholder="Brand kit" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={NONE}>No brand kit</SelectItem>
                {brandKits.map((b) => (
                  <SelectItem key={b.id} value={b.id}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </SheetHeader>

        <ScrollArea className="flex-1">
          <div className="space-y-4 p-3">
            {messagesQuery.data?.hasMore && (
              <div className="flex justify-center">
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs"
                  onClick={() => setLimit((l) => l + AI_CHAT_MESSAGE_PAGE_SIZE)}
                >
                  Load earlier messages
                </Button>
              </div>
            )}

            {messagesQuery.isLoading && conversationId && (
              <div className="flex justify-center py-6 text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" />
              </div>
            )}

            {!conversationId && messages.length === 0 && (
              <div className="space-y-2 py-10 text-center">
                <Sparkles className="mx-auto h-6 w-6 text-primary" />
                <p className="text-sm font-medium">Start a new conversation</p>
                <p className="mx-auto max-w-xs text-xs text-muted-foreground">
                  Ask questions, or pick “Create asset” to generate a standalone deliverable using your
                  avatars, products, and brand kits.
                </p>
              </div>
            )}

            {messages.map((message) => (
              <AiChatMessageItem
                key={message.id}
                message={message}
                images={(imagesQuery.data ?? []).filter((i) => i.message_id === message.id)}
                streamingText={message.id === stream.assistantMessageId ? stream.text : undefined}
                savedAsset={savedAssetByMessage.get(message.id) ?? null}
              />
            ))}

            {pendingUserMessage && (
              <div className="flex justify-end">
                <div className="max-w-[85%] rounded-xl bg-primary/80 px-3 py-2 text-sm text-primary-foreground">
                  {pendingUserMessage}
                </div>
              </div>
            )}

            {isBusy && !streamingAssistantVisible && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground" role="status" aria-live="polite">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {stream.text || (mode === "asset" ? "Generating your deliverable…" : "Thinking…")}
              </div>
            )}

            {stream.error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription className="text-xs">{stream.error}</AlertDescription>
              </Alert>
            )}

            <div ref={bottomRef} />
          </div>
        </ScrollArea>

        <AiChatComposer
          mode={mode}
          onModeChange={setMode}
          assetType={assetType}
          onAssetTypeChange={setAssetType}
          attachments={attachments}
          onAttach={handleAttach}
          onRemoveAttachment={(attachment) =>
            attachmentMutations.remove.mutate(attachment, {
              onError: (e) => toast.error(e instanceof Error ? e.message : "Could not remove file"),
            })
          }
          isUploading={attachmentMutations.upload.isPending}
          isBusy={isBusy}
          onSend={(message, attachmentIds) =>
            send({
              message,
              mode,
              assetType,
              avatarId,
              productId,
              brandKitId,
              attachmentIds,
            })
          }
        />
      </SheetContent>
    </Sheet>
  );
}
