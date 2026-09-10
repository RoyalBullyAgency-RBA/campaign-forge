import { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { ChatMessage } from "./ChatMessage";
import { ChatSidebar } from "./ChatSidebar";
import { SaveAssetDialog } from "./SaveAssetDialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Send, Loader2, Sparkles } from "lucide-react";

const SUGGESTED_PROMPTS = [
  "Rewrite the ad copy in a more urgent, direct response tone",
  "Give me 5 alternative headline variations for the email",
  "Write a longer version of the landing page hero section",
  "Create a 30-second video script hook for TikTok",
  "Suggest 3 A/B test ideas for this campaign",
  "Write a follow-up email sequence (3 emails) based on this campaign",
];
import { toast } from "sonner";

interface Message {
  id?: string;
  role: "user" | "assistant";
  content: string;
  customAsset?: { id: string; label: string };
  pending?: boolean;
  failed?: boolean;
  placeholderId?: string;
}

interface CampaignChatProps {
  campaignId: string;
  campaignAvatarId: string;
  campaignProductId: string;
}

export function CampaignChat({ campaignId, campaignAvatarId, campaignProductId }: CampaignChatProps) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [activeConvId, setActiveConvId] = useState<string | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isStreaming, setIsStreaming] = useState(false);
  const [selectedAvatarId, setSelectedAvatarId] = useState(campaignAvatarId);
  const [selectedProductId, setSelectedProductId] = useState(campaignProductId);
  const [saveDialogOpen, setSaveDialogOpen] = useState(false);
  const [savingContent, setSavingContent] = useState("");
  const [savingMessageId, setSavingMessageId] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Fetch conversations for this campaign
  const { data: conversations = [] } = useQuery({
    queryKey: ["chat-conversations", campaignId],
    queryFn: async () => {
      const { data } = await supabase
        .from("chat_conversations")
        .select("id, title, created_at")
        .eq("campaign_id", campaignId)
        .order("updated_at", { ascending: false });
      return data ?? [];
    },
    enabled: !!campaignId && !!user,
  });

  // Fetch avatars & products for dropdowns
  const { data: avatars = [] } = useQuery({
    queryKey: ["avatars-list"],
    queryFn: async () => {
      const { data } = await supabase.from("avatars").select("id, name").order("name");
      return data ?? [];
    },
    enabled: !!user,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products-list"],
    queryFn: async () => {
      const { data } = await supabase.from("products").select("id, name").order("name");
      return data ?? [];
    },
    enabled: !!user,
  });

  // Fetch campaign name (used for schema-compliant manual saves)
  const { data: campaign } = useQuery({
    queryKey: ["campaign-name", campaignId],
    queryFn: async () => {
      const { data } = await supabase.from("campaigns").select("name").eq("id", campaignId).maybeSingle();
      return data;
    },
    enabled: !!campaignId,
  });

  // Fetch custom assets that originated from messages in this conversation,
  // so historical assistant messages can show the "Saved as Custom Asset" pill on reload.
  const { data: convCustomAssets = [] } = useQuery({
    queryKey: ["conv-custom-assets", activeConvId],
    queryFn: async () => {
      if (!activeConvId) return [];
      const { data } = await supabase
        .from("custom_assets")
        .select("id, custom_type_label, chat_message_id")
        .eq("conversation_id", activeConvId)
        .not("chat_message_id", "is", null);
      return data ?? [];
    },
    enabled: !!activeConvId,
  });

  // Load messages when conversation changes
  useEffect(() => {
    if (!activeConvId) {
      setMessages([]);
      return;
    }
    (async () => {
      const { data } = await supabase
        .from("chat_messages")
        .select("id, role, content")
        .eq("conversation_id", activeConvId)
        .order("created_at");
      setMessages((data ?? []).filter((m: any) => m.role !== "system") as Message[]);
    })();
  }, [activeConvId]);

  // Merge custom-asset pills onto historical assistant messages
  const messagesWithAssets = useMemo(() => {
    if (!convCustomAssets.length) return messages;
    const byMsgId = new Map<string, { id: string; label: string }>();
    for (const ca of convCustomAssets as any[]) {
      if (ca.chat_message_id) {
        byMsgId.set(ca.chat_message_id, {
          id: ca.id,
          label: ca.custom_type_label ?? "Custom Asset",
        });
      }
    }
    return messages.map((m) => {
      if (m.customAsset || !m.id) return m;
      const match = byMsgId.get(m.id);
      return match ? { ...m, customAsset: match } : m;
    });
  }, [messages, convCustomAssets]);

  // Auto-scroll
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleNewChat = () => {
    setActiveConvId(null);
    setMessages([]);
    setInput("");
  };

  const handleSend = useCallback(async () => {
    const text = input.trim();
    if (!text || isStreaming) return;

    setInput("");
    setIsStreaming(true);

    // Optimistically add user message + synthetic assistant placeholder
    const userMsg: Message = { role: "user", content: text };
    const placeholderId = `pending-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      userMsg,
      {
        role: "assistant",
        content: "Generating your asset…",
        pending: true,
        placeholderId,
      },
    ]);

    const markFailed = (msg: string) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.placeholderId === placeholderId
            ? { ...m, content: msg, pending: false, failed: true }
            : m
        )
      );
    };

    try {
      // Update context_config if we have a conversation
      if (activeConvId) {
        await supabase.from("chat_conversations").update({
          context_config: { avatar_id: selectedAvatarId, product_id: selectedProductId },
        }).eq("id", activeConvId);
      }

      const { data: { session: currentSession } } = await supabase.auth.getSession();
      const bearerToken = currentSession?.access_token ?? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

      const resp = await fetch(
        `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/custom-chat`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${bearerToken}`,
            apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
          },
          body: JSON.stringify({
            conversation_id: activeConvId,
            message: text,
            campaign_id: campaignId,
          }),
        }
      );

      if (!resp.ok) {
        const err = await resp.json().catch(() => ({ error: "Request failed" }));
        throw new Error(err.error || `Error ${resp.status}`);
      }

      // Get conversation ID from header (for new conversations)
      const newConvId = resp.headers.get("X-Conversation-Id");
      if (newConvId && !activeConvId) {
        setActiveConvId(newConvId);
        await supabase.from("chat_conversations").update({
          context_config: { avatar_id: selectedAvatarId, product_id: selectedProductId },
        }).eq("id", newConvId);
        qc.invalidateQueries({ queryKey: ["chat-conversations", campaignId] });
      }

      // Stream synthetic events only — no token rendering anymore.
      const reader = resp.body!.getReader();
      const decoder = new TextDecoder();
      let textBuffer = "";

      const handleEvent = (parsed: any) => {
        if (parsed.status === "generating") {
          // Placeholder already showing.
          return;
        }
        if (parsed.status === "failed") {
          markFailed(parsed.message ?? "I couldn't generate that asset. Please rephrase.");
          return;
        }
        const created = parsed.custom_asset_created;
        if (created) {
          qc.invalidateQueries({ queryKey: ["custom-assets", campaignId] });
          qc.invalidateQueries({ queryKey: ["conv-custom-assets", activeConvId ?? newConvId] });
          toast.success(`Saved Custom Asset: ${created.label ?? "asset"}`);
          setMessages((prev) =>
            prev.map((m) =>
              m.placeholderId === placeholderId
                ? {
                    ...m,
                    customAsset: { id: created.id, label: created.label },
                    pending: false,
                    content: "",
                  }
                : m
            )
          );
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        textBuffer += decoder.decode(value, { stream: true });

        let newlineIndex: number;
        while ((newlineIndex = textBuffer.indexOf("\n")) !== -1) {
          let line = textBuffer.slice(0, newlineIndex);
          textBuffer = textBuffer.slice(newlineIndex + 1);
          if (line.endsWith("\r")) line = line.slice(0, -1);
          if (line.startsWith(":") || line.trim() === "") continue;
          if (!line.startsWith("data: ")) continue;
          const jsonStr = line.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            handleEvent(JSON.parse(jsonStr));
          } catch { /* partial json */ }
        }
      }

      // Flush remaining buffer
      if (textBuffer.trim()) {
        for (let raw of textBuffer.split("\n")) {
          if (!raw) continue;
          if (raw.endsWith("\r")) raw = raw.slice(0, -1);
          if (!raw.startsWith("data: ")) continue;
          const jsonStr = raw.slice(6).trim();
          if (jsonStr === "[DONE]") continue;
          try {
            handleEvent(JSON.parse(jsonStr));
          } catch { /* ignore */ }
        }
      }

      // If neither failed nor created arrived, leave placeholder as-is —
      // it will resolve on the next reload via conv-custom-assets.
      setMessages((prev) =>
        prev.map((m) =>
          m.placeholderId === placeholderId && m.pending
            ? { ...m, pending: false, failed: true, content: "I couldn't generate that asset. Please try again." }
            : m
        )
      );

      qc.invalidateQueries({ queryKey: ["chat-conversations", campaignId] });
    } catch (err: any) {
      toast.error(err.message || "Failed to send message");
      markFailed(err.message || "Failed to send message");
    } finally {
      setIsStreaming(false);
    }
  }, [input, isStreaming, activeConvId, selectedAvatarId, selectedProductId, campaignId, qc]);

  // Save asset mutation (manual "Save as Asset" path)
  const saveAssetMutation = useMutation({
    mutationFn: async (title: string) => {
      // Strip the auto-save JSON block so the saved snippet renders as clean prose
      const cleaned = (savingContent ?? "")
        .replace(/```json:custom-asset[\s\S]*?```/gi, "")
        .trim();
      const wordCount = cleaned ? cleaned.trim().split(/\s+/).filter(Boolean).length : 0;
      const campaignName = (campaign?.name as string | undefined) ?? "";
      const structured_content = {
        asset_type: "custom_asset",
        campaign_name: campaignName,
        custom_type_label: "Saved Snippet",
        title,
        summary: cleaned.slice(0, 240).replace(/\s+/g, " ").trim(),
        intent_keywords: [] as string[],
        items: [
          {
            index: 1,
            kind: "text",
            item_title: null,
            text_content: {
              format: "markdown",
              body: cleaned,
              word_count_estimate: wordCount,
            },
            image: null,
            notes: null,
          },
        ],
        delivery_notes: null,
      };
      const { error } = await supabase.from("custom_assets").insert({
        user_id: user!.id,
        campaign_id: campaignId,
        conversation_id: activeConvId,
        chat_message_id: savingMessageId,
        title,
        content: cleaned,
        custom_type_label: "Saved Snippet",
        source: "chat_manual",
        structured_content,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Asset saved!");
      setSaveDialogOpen(false);
      qc.invalidateQueries({ queryKey: ["custom-assets", campaignId] });
      qc.invalidateQueries({ queryKey: ["conv-custom-assets", activeConvId] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const handleSaveAsAsset = (content: string, messageId?: string) => {
    setSavingContent(content);
    setSavingMessageId(messageId ?? null);
    setSaveDialogOpen(true);
  };

  return (
    <div className="flex flex-col lg:flex-row gap-4 mt-4">
      {/* Sidebar */}
      <div className="lg:w-56 shrink-0">
        <ChatSidebar
          conversations={conversations}
          activeId={activeConvId}
          onSelect={setActiveConvId}
          onNew={handleNewChat}
        />
      </div>

      {/* Chat area */}
      <div className="flex-1 flex flex-col glass-panel rounded-xl overflow-hidden min-h-[500px]">
        {/* Context dropdowns */}
        <div className="flex flex-wrap items-center gap-2 p-3 border-b border-border bg-muted/30">
          <span className="text-xs text-muted-foreground">Context:</span>
          <Select value={selectedAvatarId} onValueChange={setSelectedAvatarId}>
            <SelectTrigger className="h-7 text-xs w-[160px]">
              <SelectValue placeholder="Select avatar" />
            </SelectTrigger>
            <SelectContent>
              {avatars.map((a: any) => (
                <SelectItem key={a.id} value={a.id}>{a.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={selectedProductId} onValueChange={setSelectedProductId}>
            <SelectTrigger className="h-7 text-xs w-[160px]">
              <SelectValue placeholder="Select product" />
            </SelectTrigger>
            <SelectContent>
              {products.map((p: any) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {messages.length === 0 && (
            <div className="flex flex-col items-center justify-center h-full text-center px-4 py-6">
              <div className="rounded-full bg-primary/10 p-3 mb-4">
                <Sparkles className="h-7 w-7 text-primary" />
              </div>
              <h3 className="text-base font-semibold text-foreground">Campaign AI Assistant</h3>
              <p className="text-sm text-muted-foreground mt-1 max-w-md">
                I know your avatar, product, and all generated assets. Ask me anything about your campaign.
              </p>
              <div className="mt-6 flex flex-wrap justify-center gap-2 max-w-2xl">
                {SUGGESTED_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => {
                      setInput(prompt);
                      textareaRef.current?.focus();
                    }}
                    className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-muted/50 hover:border-primary/40 transition-colors"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messagesWithAssets.map((msg, i) => (
            <ChatMessage
              key={i}
              role={msg.role}
              content={msg.content}
              campaignId={campaignId}
              customAsset={msg.customAsset}
              pending={msg.pending}
              failed={msg.failed}
              isStreaming={isStreaming && i === messages.length - 1 && msg.role === "assistant" && !msg.pending && !msg.failed && !msg.customAsset}
              onSaveAsAsset={
                msg.role === "assistant" && !msg.customAsset && !msg.pending && !msg.failed
                  ? () => handleSaveAsAsset(msg.content, msg.id)
                  : undefined
              }
            />
          ))}
          <div ref={messagesEndRef} />
        </div>

        {/* Input */}
        <div className="p-3 border-t border-border">
          <div className="flex gap-2">
            <Textarea
              ref={textareaRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder="Describe an asset to generate (e-book cover, 5-tweet thread, FAQ, banner, etc.)"
              className="resize-none min-h-[40px] max-h-[120px] text-sm"
              rows={1}
              disabled={isStreaming}
            />
            <Button
              size="icon"
              className="shrink-0 h-10 w-10"
              onClick={handleSend}
              disabled={!input.trim() || isStreaming}
            >
              {isStreaming ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
        </div>
      </div>

      <SaveAssetDialog
        open={saveDialogOpen}
        onOpenChange={setSaveDialogOpen}
        onSave={(title) => saveAssetMutation.mutate(title)}
        isSaving={saveAssetMutation.isPending}
      />
    </div>
  );
}
