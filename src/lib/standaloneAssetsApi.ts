// Standalone Assets — library, detail, editing and regeneration API (Phase 6).
//
// Reads run as the signed-in user, so RLS is the authorization boundary.
// Every mutation goes through an RPC or Edge Function that re-checks ownership
// server-side: the browser never writes version history or image state directly.

import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { AI_CHAT_BUCKET, type StandaloneAsset } from "@/lib/aiChatApi";

export type { StandaloneAsset };
export type StandaloneAssetImage = Database["public"]["Tables"]["standalone_asset_images"]["Row"];
export type StandaloneAssetVersion = Database["public"]["Tables"]["standalone_asset_versions"]["Row"];

export const STANDALONE_ASSETS_PAGE_SIZE = 24;

export interface ListStandaloneAssetsParams {
  search?: string;
  assetType?: string | "all";
  page?: number;
  pageSize?: number;
}

/** One page of the caller's Standalone Assets, newest first. */
export async function listStandaloneAssets(params: ListStandaloneAssetsParams = {}) {
  const pageSize = params.pageSize ?? STANDALONE_ASSETS_PAGE_SIZE;
  const page = params.page ?? 0;
  const from = page * pageSize;

  let query = supabase
    .from("standalone_assets")
    .select("*", { count: "exact" })
    .order("updated_at", { ascending: false })
    .range(from, from + pageSize - 1);

  if (params.assetType && params.assetType !== "all") {
    query = query.eq("asset_type", params.assetType);
  }
  const search = params.search?.trim();
  if (search) {
    // Escape PostgREST pattern separators so a comma or paren can't alter the filter.
    const safe = search.replace(/[%,()]/g, " ").trim();
    if (safe) query = query.or(`title.ilike.%${safe}%,text_content.ilike.%${safe}%`);
  }

  const { data, error, count } = await query;
  if (error) throw error;
  return { assets: data ?? [], total: count ?? 0 };
}

export async function getStandaloneAsset(assetId: string) {
  const { data, error } = await supabase
    .from("standalone_assets")
    .select("*")
    .eq("id", assetId)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function listStandaloneAssetImages(assetId: string) {
  const { data, error } = await supabase
    .from("standalone_asset_images")
    .select("*")
    .eq("standalone_asset_id", assetId)
    .order("variation_index", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

export async function listStandaloneAssetVersions(assetId: string) {
  const { data, error } = await supabase
    .from("standalone_asset_versions")
    .select("*")
    .eq("standalone_asset_id", assetId)
    .order("version_number", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

/** Signed URL for a private standalone asset image (1 hour). */
export async function getStandaloneImageUrl(filePath: string, expiresInSeconds = 3600) {
  const { data, error } = await supabase.storage
    .from(AI_CHAT_BUCKET)
    .createSignedUrl(filePath, expiresInSeconds);
  if (error) throw error;
  return data.signedUrl;
}

/** Rename only — content edits must go through saveStandaloneAssetEdit. */
export async function renameStandaloneAsset(assetId: string, title: string) {
  const trimmed = title.trim();
  if (!trimmed) throw new Error("Title cannot be empty");
  const { error } = await supabase
    .from("standalone_assets")
    .update({ title: trimmed.slice(0, 200) })
    .eq("id", assetId);
  if (error) throw error;
}

/**
 * Persist a manual content edit as a NEW version. The RPC snapshots the state
 * being replaced first, so previous versions are never overwritten.
 */
export async function saveStandaloneAssetEdit(
  assetId: string,
  content: Record<string, unknown>,
  textContent: string,
) {
  const { data, error } = await supabase.rpc("standalone_asset_save_edit", {
    p_asset_id: assetId,
    p_content: content as never,
    p_text_content: textContent,
  });
  if (error) throw error;
  return data;
}

/** Replay an earlier version forward as a new version (history stays intact). */
export async function restoreStandaloneAssetVersion(assetId: string, versionNumber: number) {
  const { data, error } = await supabase.rpc("standalone_asset_restore_version", {
    p_asset_id: assetId,
    p_version_number: versionNumber,
  });
  if (error) throw error;
  return data;
}

/** Server-side regeneration. Failure leaves the current version untouched. */
export async function regenerateStandaloneAsset(assetId: string, userInstructions?: string) {
  const { data, error } = await supabase.functions.invoke("regenerate-standalone-asset", {
    body: { asset_id: assetId, ...(userInstructions ? { user_instructions: userInstructions } : {}) },
  });
  if (error) throw error;
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data as { asset_id: string; version_number: number; images_queued: number };
}

/** Retry image generation for a standalone asset (optionally one variation). */
export async function retryStandaloneAssetImages(assetId: string, onlyIndex?: number) {
  const { data, error } = await supabase.functions.invoke("generate-standalone-asset-images", {
    body: {
      standalone_asset_id: assetId,
      ...(typeof onlyIndex === "number" ? { only_index: onlyIndex } : {}),
    },
  });
  if (error) throw error;
  return data;
}

/**
 * Delete this asset only. The originating chat message and conversation are
 * left untouched — a saved asset is a snapshot, not the conversation itself.
 */
export async function deleteStandaloneAsset(assetId: string) {
  const { data, error } = await supabase.functions.invoke("delete-standalone-asset", {
    body: { asset_id: assetId },
  });
  if (error) throw error;
  if ((data as { error?: string })?.error) throw new Error((data as { error: string }).error);
  return data;
}
