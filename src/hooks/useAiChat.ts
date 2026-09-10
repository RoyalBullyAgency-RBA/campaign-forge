// React Query hooks for the standalone AI Chat panel.
// Keys are scoped by the authenticated user where the data is user-wide.

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import {
  listConversations,
  listRecentMessages,
  listAttachments,
  listImagesForMessages,
  createConversation,
  renameConversation,
  deleteConversation,
  uploadChatAttachment,
  deleteChatAttachment,
  listSavedAssetsForMessages,
  saveChatOutputAsAsset,
  type AiChatAttachment,
} from "@/lib/aiChatApi";
import { toast } from "sonner";

export function useAiChatConversations(enabled: boolean) {
  const { user } = useAuth();
  return useQuery({
    queryKey: ["ai-chat", "conversations", user?.id],
    queryFn: () => listConversations(50),
    enabled: enabled && !!user,
  });
}

export function useAiChatMessages(conversationId: string | null, limit: number, enabled: boolean) {
  return useQuery({
    queryKey: ["ai-chat", "messages", conversationId, limit],
    queryFn: () => listRecentMessages(conversationId!, limit),
    enabled: enabled && !!conversationId,
    refetchInterval: (query) => {
      const rows = query.state.data?.messages ?? [];
      const busy = rows.some(
        (m) => m.generation_status === "pending" || m.generation_status === "generating",
      );
      return busy ? 3000 : false;
    },
  });
}

export function useAiChatImages(messageIds: string[], enabled: boolean) {
  const key = messageIds.join(",");
  return useQuery({
    queryKey: ["ai-chat", "images", key],
    queryFn: () => listImagesForMessages(messageIds),
    enabled: enabled && messageIds.length > 0,
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      const busy = rows.some((i) => i.status === "queued" || i.status === "generating");
      return busy ? 4000 : false;
    },
  });
}

export function useAiChatAttachments(conversationId: string | null, enabled: boolean) {
  return useQuery({
    queryKey: ["ai-chat", "attachments", conversationId],
    queryFn: () => listAttachments(conversationId!),
    enabled: enabled && !!conversationId,
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      return rows.some((a) => a.extraction_status === "pending") ? 3000 : false;
    },
  });
}

export function useAiChatContextOptions(enabled: boolean) {
  const { user } = useAuth();
  const avatars = useQuery({
    queryKey: ["ai-chat", "avatars", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("avatars").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: enabled && !!user,
  });
  const products = useQuery({
    queryKey: ["ai-chat", "products", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("products").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: enabled && !!user,
  });
  const brandKits = useQuery({
    queryKey: ["ai-chat", "brand-kits", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.from("brand_kits").select("id, name").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: enabled && !!user,
  });
  return { avatars: avatars.data ?? [], products: products.data ?? [], brandKits: brandKits.data ?? [] };
}

export function useConversationMutations() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const invalidateList = () =>
    qc.invalidateQueries({ queryKey: ["ai-chat", "conversations", user?.id] });

  return {
    create: useMutation({
      mutationFn: (title?: string) => createConversation(user!.id, title ?? "New chat"),
      onSuccess: invalidateList,
    }),
    rename: useMutation({
      mutationFn: (vars: { id: string; title: string }) => renameConversation(vars.id, vars.title),
      onSuccess: invalidateList,
    }),
    remove: useMutation({
      mutationFn: (id: string) => deleteConversation(id),
      onSuccess: invalidateList,
    }),
  };
}

export function useAttachmentMutations(conversationId: string | null) {
  const { user } = useAuth();
  const qc = useQueryClient();
  const invalidate = () =>
    qc.invalidateQueries({ queryKey: ["ai-chat", "attachments", conversationId] });

  return {
    upload: useMutation({
      mutationFn: async (vars: { file: File; conversationId: string }) =>
        uploadChatAttachment(vars.conversationId, user!.id, vars.file),
      onSuccess: (_d, vars) =>
        qc.invalidateQueries({ queryKey: ["ai-chat", "attachments", vars.conversationId] }),
    }),
    remove: useMutation({
      mutationFn: (attachment: AiChatAttachment) => deleteChatAttachment(attachment),
      onSuccess: invalidate,
    }),
  };
}

/** Saved-state for the visible Chat Outputs, so "Saved" survives refresh and other devices. */
export function useSavedAssetsForMessages(messageIds: string[], enabled: boolean) {
  const key = messageIds.join(",");
  return useQuery({
    queryKey: ["ai-chat", "saved-assets", key],
    queryFn: () => listSavedAssetsForMessages(messageIds),
    enabled: enabled && messageIds.length > 0,
  });
}

/** Human-readable text for the errors the save RPC can raise. */
function saveErrorMessage(error: unknown): string {
  const err = error as { code?: string; message?: string } | null;
  const raw = err?.message ?? "";
  if (err?.code === "42501" || /Not authorized|Not authenticated/i.test(raw)) {
    return "You are not allowed to save this result.";
  }
  if (err?.code === "55000" || /completed outputs|asset messages/i.test(raw)) {
    return "Only completed asset results can be saved as a Standalone Asset.";
  }
  if (err?.code === "22023" || /structured asset/i.test(raw)) {
    return "This result is missing structured content and cannot be saved.";
  }
  if (err?.code === "P0002") return "This chat result no longer exists.";
  return raw || "Could not save this Standalone Asset. Please try again.";
}

export function useSaveChatOutputAsAsset() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (vars: { messageId: string; title: string }) =>
      saveChatOutputAsAsset(vars.messageId, vars.title),
    onSuccess: () => {
      // Only saved-state and library counts — chat messages themselves are untouched.
      qc.invalidateQueries({ queryKey: ["ai-chat", "saved-assets"] });
      qc.invalidateQueries({ queryKey: ["standalone-assets", user?.id] });
    },
    onError: (error) => toast.error(saveErrorMessage(error)),
  });
}
