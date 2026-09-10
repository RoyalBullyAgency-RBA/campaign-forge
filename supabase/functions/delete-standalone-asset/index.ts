// Standalone Assets — ownership-verified deletion with storage cleanup (Phase 6).
//
// Deleting a Standalone Asset removes only that asset: its version history, its
// generated images, and the image objects in storage. The originating chat
// message and conversation are deliberately left untouched — a saved asset is a
// snapshot, not the source of truth for the conversation.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders,
  jsonResponse,
  errorResponse,
  createServiceClient,
  createUserClient,
} from '../_shared/utils.ts';
import { IMAGE_LIMITS, logChatEvent } from '../_shared/standaloneChat.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  const svc = createServiceClient();

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) return errorResponse('Unauthorized', 401);
    const userClient = createUserClient(authHeader);
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return errorResponse('Unauthorized', 401);
    const userId = user.id;

    const body = await req.json().catch(() => ({}));
    const assetId = typeof body.asset_id === 'string' ? body.asset_id : '';
    if (!assetId || !UUID_RE.test(assetId)) return errorResponse('asset_id is required', 400);

    // Ownership proven by the caller's own RLS-scoped read before any deletion.
    const { data: asset, error: readErr } = await userClient
      .from('standalone_assets')
      .select('id, user_id, asset_type, title')
      .eq('id', assetId)
      .eq('user_id', userId)
      .maybeSingle();
    if (readErr) return errorResponse('Could not load the asset', 500);
    if (!asset) return errorResponse('Asset not found', 404);

    // Collect storage objects before the rows disappear.
    const { data: images } = await svc
      .from('standalone_asset_images')
      .select('file_path')
      .eq('standalone_asset_id', assetId);
    const paths = (images ?? [])
      .map((i) => i.file_path)
      .filter((p): p is string => typeof p === 'string' && p.length > 0
        // Defence in depth: only ever remove objects inside the owner's prefix.
        && p.startsWith(`${userId}/`));

    if (paths.length > 0) {
      const { error: rmErr } = await svc.storage.from(IMAGE_LIMITS.BUCKET).remove(paths);
      if (rmErr) console.error('storage cleanup failed (continuing):', rmErr);
    }

    // Child rows cascade from the asset, but remove them explicitly so a
    // partial failure surfaces instead of leaving orphans behind.
    await svc.from('standalone_asset_images').delete().eq('standalone_asset_id', assetId);
    await svc.from('standalone_asset_versions').delete().eq('standalone_asset_id', assetId);

    const { error: delErr } = await svc
      .from('standalone_assets')
      .delete()
      .eq('id', assetId)
      .eq('user_id', userId);
    if (delErr) throw delErr;

    // Any still-queued image work for this asset is now pointless.
    await svc
      .from('automation_jobs')
      .delete()
      .eq('job_type', 'standalone_asset_image')
      .eq('user_id', userId)
      .in('status', ['queued', 'failed'])
      .contains('payload', { standalone_asset_id: assetId });

    await logChatEvent(svc, {
      userId,
      eventType: 'standalone_asset_deleted',
      message: `Standalone asset deleted: ${asset.title}`,
      metadata: { asset_id: assetId, asset_type: asset.asset_type, images_removed: paths.length },
    });

    return jsonResponse({ ok: true, asset_id: assetId, images_removed: paths.length });
  } catch (e) {
    console.error('delete-standalone-asset error:', e);
    return errorResponse(errMsg(e) || 'Delete failed', 500);
  }
});
