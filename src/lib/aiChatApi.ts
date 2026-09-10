// Standalone AI Chat — conversation management API (Phase 2, no UI).
//
// Every operation here runs as the signed-in user through the normal Supabase
// client, so RLS is the authorization boundary: a caller can only ever see or
// change their own conversations, messages and attachments.

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type AiChatConversation = Database["public"]["Tables"]["ai_chat_conversations"]["Row"];
export type AiChatMessage = Database["public"]["Tables"]["ai_chat_messages"]["Row"];

export const CANONICAL_ASSET_TYPES = [
  "campaign_brief",
  "ad_copy",
  "social_captions",
  "email_copy",
  "landing_page_copy",
  "blog_post",
  "image_prompts",
  "banner_graphics",
  "video_script",
  "offer_variations",
  "cta_variations",
  "metadata",
] as const;

export type CanonicalAssetType = (typeof CANONICAL_ASSET_TYPES)[number];

export const AI_CHAT_MESSAGE_MAX_CHARS = 8_000;
export const AI_CHAT_MESSAGE_PAGE_SIZE = 50;

/** Private bucket that holds chat reference files and generated chat images. */
export const AI_CHAT_BUCKET = "ai-chat-files";
/** Reference files per request, mirroring the backend limit. */
export const AI_CHAT_ATTACHMENTS_MAX = 5;
export const AI_CHAT_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
export const AI_CHAT_ACCEPTED_FILE_TYPES =
  ".txt,.md,.csv,.tsv,.json,.xml,.yaml,.yml,.html,.htm,.log,.pdf,.docx";

export type AiChatAttachment = Database["public"]["Tables"]["ai_chat_attachments"]["Row"];
export type AiChatMessageImage = Database["public"]["Tables"]["ai_chat_message_images"]["Row"];


/** All of the caller's conversations, most recently active first. */
export async function listConversations(limit = 50, offset = 0) {
  const { data, error } = await supabase
    .from("ai_chat_conversations")
    .select("*")
    .order("updated_at", { ascending: false })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return data ?? [];
}

/** One conversation. Returns null when it does not exist or is not the caller's. */
export async function getConversation(conversationId: string) {
  const { data, error } = await supabase
    .from("ai_chat_conversations")
    .select("*")
    .eq("id", conversationId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/** Paginated messages for a conversation, oldest first. */
export async function listMessages(
  conversationId: string,
  { limit = AI_CHAT_MESSAGE_PAGE_SIZE, offset = 0 }: { limit?: number; offset?: number } = {},
) {
  const { data, error } = await supabase
    .from("ai_chat_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true })
    .range(offset, offset + limit - 1);
  if (error) throw error;
  return data ?? [];
}

export async function createConversation(userId: string, title = "New chat") {
  const { data, error } = await supabase
    .from("ai_chat_conversations")
    .insert({ user_id: userId, title: title.trim().slice(0, 120) || "New chat" })
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

export async function renameConversation(conversationId: string, title: string) {
  const clean = title.trim().slice(0, 120);
  if (!clean) throw new Error("Title cannot be empty");
  const { data, error } = await supabase
    .from("ai_chat_conversations")
    .update({ title: clean })
    .eq("id", conversationId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

/**
 * Destructive — the caller must confirm before this is called.
 * Removes the conversation's stored files first so no orphaned objects remain
 * in storage after the cascading row delete.
 */
export async function deleteConversation(conversationId: string) {
  await removeConversationStorage(conversationId);
  const { error } = await supabase
    .from("ai_chat_conversations")
    .delete()
    .eq("id", conversationId);
  if (error) throw error;
}

async function removeConversationStorage(conversationId: string) {
  const paths: string[] = [];

  const { data: attachments } = await supabase
    .from("ai_chat_attachments")
    .select("file_path")
    .eq("conversation_id", conversationId);
  for (const a of attachments ?? []) if (a.file_path) paths.push(a.file_path);

  const { data: messages } = await supabase
    .from("ai_chat_messages")
    .select("id")
    .eq("conversation_id", conversationId);
  const messageIds = (messages ?? []).map((m) => m.id);
  if (messageIds.length > 0) {
    const { data: images } = await supabase
      .from("ai_chat_message_images")
      .select("file_path")
      .in("message_id", messageIds);
    for (const i of images ?? []) if (i.file_path) paths.push(i.file_path);
  }

  if (paths.length > 0) {
    await supabase.storage.from(AI_CHAT_BUCKET).remove(paths);
  }
}


/**
 * Update the optional Avatar / Product / Brand Kit context. Each id is read back
 * through the caller's own client first, so RLS proves they may use it.
 */
export async function updateConversationContext(
  conversationId: string,
  context: { avatar_id?: string | null; product_id?: string | null; brand_kit_id?: string | null },
) {
  const patch: {
    selected_avatar_id?: string | null;
    selected_product_id?: string | null;
    selected_brand_kit_id?: string | null;
  } = {};

  if (context.avatar_id !== undefined) {
    if (context.avatar_id) await assertAccessible("avatars", context.avatar_id, "Avatar");
    patch.selected_avatar_id = context.avatar_id;
  }
  if (context.product_id !== undefined) {
    if (context.product_id) await assertAccessible("products", context.product_id, "Product");
    patch.selected_product_id = context.product_id;
  }
  if (context.brand_kit_id !== undefined) {
    if (context.brand_kit_id) await assertAccessible("brand_kits", context.brand_kit_id, "Brand Kit");
    patch.selected_brand_kit_id = context.brand_kit_id;
  }

  if (Object.keys(patch).length === 0) return getConversation(conversationId);

  const { data, error } = await supabase
    .from("ai_chat_conversations")
    .update(patch)
    .eq("id", conversationId)
    .select("*")
    .single();
  if (error) throw error;
  return data;
}

async function assertAccessible(table: "avatars" | "products" | "brand_kits", id: string, label: string) {
  const { data, error } = await supabase.from(table).select("id").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) throw new Error(`${label} is not accessible`);
}

/**
 * Send a message to the standalone AI chat backend.
 * Returns the raw streaming Response — the caller reads the SSE frames.
 * Persisted database state is authoritative; a disconnect never corrupts it.
 */
export async function sendAiChatMessage(payload: {
  conversation_id?: string | null;
  message: string;
  response_mode?: "auto" | "text" | "asset";
  requested_asset_type?: CanonicalAssetType | null;
  avatar_id?: string | null;
  product_id?: string | null;
  brand_kit_id?: string | null;
  attachment_ids?: string[];
  client_request_id?: string;
  title?: string;
}): Promise<Response> {
  const { data: sessionData } = await supabase.auth.getSession();
  const token = sessionData.session?.access_token;
  if (!token) throw new Error("You must be signed in to use AI Chat");

  const url = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/ai-chat`;
  return fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      apikey: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
    },
    body: JSON.stringify({
      client_request_id: crypto.randomUUID(),
      ...payload,
    }),
  });
}

// --------------------------------------------------------------- attachments

/** Reference files already attached to a conversation, oldest first. */
export async function listAttachments(conversationId: string) {
  const { data, error } = await supabase
    .from("ai_chat_attachments")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/**
 * Upload a reference file into the private chat bucket, record it, and kick off
 * text extraction. Extraction results are written server-side only.
 */
export async function uploadChatAttachment(
  conversationId: string,
  userId: string,
  file: File,
): Promise<AiChatAttachment> {
  if (file.size > AI_CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error("Files must be 25MB or smaller");
  }

  const existing = await listAttachments(conversationId);
  if (existing.length >= AI_CHAT_ATTACHMENTS_MAX) {
    throw new Error(`You can attach at most ${AI_CHAT_ATTACHMENTS_MAX} files to a chat`);
  }

  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(-120);
  const filePath = `${userId}/attachments/${conversationId}/${crypto.randomUUID()}-${safeName}`;

  const { error: uploadError } = await supabase.storage
    .from(AI_CHAT_BUCKET)
    .upload(filePath, file, { contentType: file.type || "application/octet-stream", upsert: false });
  if (uploadError) throw uploadError;

  const { data, error } = await supabase
    .from("ai_chat_attachments")
    .insert({
      conversation_id: conversationId,
      uploaded_by: userId,
      file_name: file.name.slice(0, 200),
      file_path: filePath,
      mime_type: file.type || null,
      size_bytes: file.size,
    })
    .select("*")
    .single();
  if (error) {
    await supabase.storage.from(AI_CHAT_BUCKET).remove([filePath]);
    throw error;
  }

  // Extraction is best-effort: the file stays usable as a descriptor if it fails.
  try {
    await supabase.functions.invoke("extract-file-text", {
      body: {
        table: "ai_chat_attachments",
        bucket: AI_CHAT_BUCKET,
        file_id: data.id,
        file_path: filePath,
      },
    });
  } catch (e) {
    console.error("extract-file-text failed", e);
  }

  return data;
}

/** Removes the stored object and the row. */
export async function deleteChatAttachment(attachment: Pick<AiChatAttachment, "id" | "file_path">) {
  if (attachment.file_path) {
    await supabase.storage.from(AI_CHAT_BUCKET).remove([attachment.file_path]);
  }
  const { error } = await supabase.from("ai_chat_attachments").delete().eq("id", attachment.id);
  if (error) throw error;
}

// -------------------------------------------------------------- chat images

/** Image jobs belonging to one chat output, ordered by variation. */
export async function listMessageImages(messageId: string) {
  const { data, error } = await supabase
    .from("ai_chat_message_images")
    .select("*")
    .eq("message_id", messageId)
    .order("variation_index", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

/** Signed URL for a private chat image or attachment (1 hour). */
export async function getChatFileUrl(filePath: string, expiresInSeconds = 3600) {
  const { data, error } = await supabase.storage
    .from(AI_CHAT_BUCKET)
    .createSignedUrl(filePath, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

/**
 * Retry image generation for one chat output. Ownership is re-checked
 * server-side; clients can never mark an image completed themselves.
 */
export async function retryMessageImages(messageId: string, onlyIndex?: number) {
  const { data, error } = await supabase.functions.invoke("generate-ai-chat-images", {
    body: { message_id: messageId, ...(typeof onlyIndex === "number" ? { only_index: onlyIndex } : {}) },
  });
  if (error) throw error;
  return data;
}

/**
 * The most recent `limit` messages of a conversation, oldest-first.
 * Used by the chat panel so long histories load from the end and page backwards.
 */
export async function listRecentMessages(conversationId: string, limit = AI_CHAT_MESSAGE_PAGE_SIZE) {
  const { data, error } = await supabase
    .from("ai_chat_messages")
    .select("*")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: false })
    .limit(limit + 1);
  if (error) throw error;
  const rows = data ?? [];
  const hasMore = rows.length > limit;
  return { messages: rows.slice(0, limit).reverse(), hasMore };
}

/** All images for a set of chat outputs in one round-trip. */
export async function listImagesForMessages(messageIds: string[]) {
  if (messageIds.length === 0) return [] as AiChatMessageImage[];
  const { data, error } = await supabase
    .from("ai_chat_message_images")
    .select("*")
    .in("message_id", messageIds)
    .order("variation_index", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ------------------------------------------------------- save as asset (P5)

export type StandaloneAsset = Database["public"]["Tables"]["standalone_assets"]["Row"];

/**
 * Convert one completed Chat Output into a Standalone Asset.
 *
 * The atomic RPC owns authorization, validation, the image snapshot, and
 * idempotency — calling it twice for the same message returns the same asset id.
 * The browser never inserts into standalone_assets directly.
 */
export async function saveChatOutputAsAsset(messageId: string, title?: string) {
  const { data, error } = await supabase.rpc("save_ai_chat_output_as_asset", {
    p_message_id: messageId,
  });
  if (error) throw error;
  const assetId = data as string;

  // The RPC derives the title from the output; honour an edited title, but only
  // when the row is still the one we just created (owner-scoped by RLS).
  const trimmed = title?.trim();
  if (trimmed) {
    const { error: renameError } = await supabase
      .from("standalone_assets")
      .update({ title: trimmed })
      .eq("id", assetId)
      .eq("source_message_id", messageId);
    if (renameError) throw renameError;
  }
  return assetId;
}

/** Saved Standalone Assets for a set of Chat Outputs, so the UI can show saved state. */
export async function listSavedAssetsForMessages(messageIds: string[]) {
  if (messageIds.length === 0) return [] as Pick<StandaloneAsset, "id" | "title" | "source_message_id">[];
  const { data, error } = await supabase
    .from("standalone_assets")
    .select("id, title, source_message_id")
    .in("source_message_id", messageIds);
  if (error) throw error;
  return data ?? [];
}
