// Standalone AI Chat panel state.
//
// Mounted once inside the authenticated shell so the panel keeps its active
// conversation and any in-flight generation across route navigation. The
// database is always authoritative — this state is only the live view of it.

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  sendAiChatMessage,
  type CanonicalAssetType,
} from "@/lib/aiChatApi";

export type AiChatMode = "auto" | "text" | "asset";

export interface AiChatStreamState {
  /** Conversation the current generation belongs to. */
  conversationId: string | null;
  assistantMessageId: string | null;
  /** Text streamed so far (text mode only). */
  text: string;
  status: "idle" | "sending" | "generating" | "validating" | "retrying";
  error: string | null;
}

const IDLE_STREAM: AiChatStreamState = {
  conversationId: null,
  assistantMessageId: null,
  text: "",
  status: "idle",
  error: null,
};

export interface SendOptions {
  message: string;
  mode: AiChatMode;
  assetType?: CanonicalAssetType | null;
  avatarId?: string | null;
  productId?: string | null;
  brandKitId?: string | null;
  attachmentIds?: string[];
}

interface AiChatPanelContextValue {
  isOpen: boolean;
  open: (trigger?: HTMLElement | null) => void;
  close: () => void;
  toggle: (trigger?: HTMLElement | null) => void;
  conversationId: string | null;
  setConversationId: (id: string | null) => void;
  startNewConversation: () => void;
  stream: AiChatStreamState;
  isBusy: boolean;
  send: (options: SendOptions) => Promise<void>;
  /** Message the user just submitted, shown optimistically until it persists. */
  pendingUserMessage: string | null;
}

const AiChatPanelContext = createContext<AiChatPanelContextValue | null>(null);

export function AiChatPanelProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [stream, setStream] = useState<AiChatStreamState>(IDLE_STREAM);
  const [pendingUserMessage, setPendingUserMessage] = useState<string | null>(null);
  const triggerRef = useRef<HTMLElement | null>(null);
  const inFlight = useRef(false);

  const open = useCallback((trigger?: HTMLElement | null) => {
    if (trigger) triggerRef.current = trigger;
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    // Restore focus to whatever opened the panel.
    window.setTimeout(() => triggerRef.current?.focus?.(), 0);
  }, []);

  const toggle = useCallback(
    (trigger?: HTMLElement | null) => (isOpen ? close() : open(trigger)),
    [isOpen, open, close],
  );

  const startNewConversation = useCallback(() => {
    setConversationId(null);
    setPendingUserMessage(null);
    setStream(IDLE_STREAM);
  }, []);

  const invalidate = useCallback(
    (convId: string | null) => {
      qc.invalidateQueries({ queryKey: ["ai-chat", "conversations", user?.id] });
      if (convId) {
        qc.invalidateQueries({ queryKey: ["ai-chat", "messages", convId] });
      }
    },
    [qc, user?.id],
  );

  const send = useCallback(
    async (options: SendOptions) => {
      if (inFlight.current) return; // never double-send
      const text = options.message.trim();
      if (!text) return;

      inFlight.current = true;
      setPendingUserMessage(text);
      setStream({
        conversationId,
        assistantMessageId: null,
        text: "",
        status: "sending",
        error: null,
      });

      let activeConv = conversationId;
      try {
        const response = await sendAiChatMessage({
          conversation_id: conversationId,
          message: text,
          response_mode: options.mode,
          requested_asset_type: options.mode === "asset" ? options.assetType ?? null : null,
          avatar_id: options.avatarId ?? null,
          product_id: options.productId ?? null,
          brand_kit_id: options.brandKitId ?? null,
          attachment_ids: options.attachmentIds ?? [],
          title: text.slice(0, 60),
        });

        if (!response.ok || !response.body) {
          let message = "AI Chat is unavailable right now. Please try again.";
          try {
            const body = await response.json();
            if (body?.error) message = String(body.error);
          } catch {
            /* keep the default message */
          }
          if (response.status === 429) message = "Rate limit reached — please wait a moment and try again.";
          if (response.status === 402) message = "AI credits are exhausted. Add credits to continue.";
          throw new Error(message);
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let streamed = "";

        // eslint-disable-next-line no-constant-condition
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const line = frame.split("\n").find((l) => l.startsWith("data: "));
            if (!line) continue;
            let payload: any;
            try {
              payload = JSON.parse(line.slice(6));
            } catch {
              continue;
            }

            if (payload.type === "meta") {
              activeConv = payload.conversation_id ?? activeConv;
              if (payload.conversation_id && payload.conversation_id !== conversationId) {
                setConversationId(payload.conversation_id);
              }
              setStream((s) => ({
                ...s,
                conversationId: payload.conversation_id ?? s.conversationId,
                assistantMessageId: payload.assistant_message_id ?? null,
                status: "generating",
              }));
              // The optimistic user row now exists server-side.
              invalidate(payload.conversation_id ?? activeConv);
              setPendingUserMessage(null);
            } else if (payload.type === "status") {
              setStream((s) => ({ ...s, status: payload.status ?? s.status }));
            } else if (payload.type === "delta") {
              streamed += payload.text ?? "";
              setStream((s) => ({ ...s, text: streamed, status: "generating" }));
            } else if (payload.type === "error") {
              setStream((s) => ({ ...s, status: "idle", error: payload.message ?? "Generation failed" }));
            }
          }
        }

        setStream(IDLE_STREAM);
        invalidate(activeConv);
      } catch (e) {
        // The server keeps working on its own; surface the client-side failure.
        setStream({
          conversationId: activeConv,
          assistantMessageId: null,
          text: "",
          status: "idle",
          error: e instanceof Error ? e.message : "Something went wrong",
        });
        setPendingUserMessage(null);
        invalidate(activeConv);
      } finally {
        inFlight.current = false;
      }
    },
    [conversationId, invalidate],
  );

  const value = useMemo<AiChatPanelContextValue>(
    () => ({
      isOpen,
      open,
      close,
      toggle,
      conversationId,
      setConversationId,
      startNewConversation,
      stream,
      isBusy: stream.status !== "idle",
      send,
      pendingUserMessage,
    }),
    [isOpen, open, close, toggle, conversationId, startNewConversation, stream, send, pendingUserMessage],
  );

  return <AiChatPanelContext.Provider value={value}>{children}</AiChatPanelContext.Provider>;
}

export function useAiChatPanel() {
  const ctx = useContext(AiChatPanelContext);
  if (!ctx) throw new Error("useAiChatPanel must be used inside AiChatPanelProvider");
  return ctx;
}
