// Standalone Assets — durable image generation worker (Phase 6).
//
// Fulfils `standalone_asset_images` rows that were queued by
// regenerate-standalone-asset (or by an owner retrying one variation).
// Ownership is never taken from the request body: internal calls are proven
// through the automation_jobs row, user calls through their JWT.
//
// Request (POST JSON):
//   standalone_asset_id: uuid
//   only_index?: number   (regenerate a single variation)
//   job_id?: string       (internal calls)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import { corsHeaders, createServiceClient, createUserClient } from '../_shared/utils.ts';
import { IMAGE_LIMITS } from '../_shared/standaloneChat.ts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function requestImageBytes(
  apiKey: string,
  styleId: string,
  prompt: string,
): Promise<{ bytes: Uint8Array; format: string }> {
  const createRes = await fetch('https://cloud.leonardo.ai/api/rest/v2/generations', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify({
      model: 'gemini-2.5-flash-image',
      parameters: {
        width: 1024,
        height: 1024,
        prompt,
        quantity: 1,
        style_ids: [styleId],
        prompt_enhance: 'OFF',
      },
      public: false,
    }),
  });
  if (!createRes.ok) {
    const t = await createRes.text();
    throw new Error(`Image provider request failed: ${createRes.status} — ${t.slice(0, 300)}`);
  }
  const createData = await createRes.json();
  const generationId: string =
    createData?.id ?? createData?.generation_id ?? createData?.sdGenerationJob?.generationId;
  if (!generationId) throw new Error('Image provider did not return a generation id');

  // Poll until the provider finishes.
  let imageUrl: string | null = null;
  for (let i = 0; i < 40; i++) {
    await sleep(3000);
    const pollRes = await fetch(`https://cloud.leonardo.ai/api/rest/v2/generations/${generationId}`, {
      headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' },
    });
    if (!pollRes.ok) continue;
    const pollData = await pollRes.json();
    const status = pollData?.status ?? pollData?.generations_by_pk?.status;
    const images = pollData?.images ?? pollData?.generations_by_pk?.generated_images ?? [];
    if (Array.isArray(images) && images.length > 0) {
      imageUrl = images[0]?.url ?? images[0]?.image_url ?? null;
      if (imageUrl) break;
    }
    if (status === 'FAILED' || status === 'failed') throw new Error('Image provider reported a failed generation');
  }
  if (!imageUrl) throw new Error('Timed out waiting for the generated image');

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Could not download the generated image (${imgRes.status})`);
  const bytes = new Uint8Array(await imgRes.arrayBuffer());
  const format = imageUrl.toLowerCase().includes('.png') ? 'png' : 'jpg';
  return { bytes, format };
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const svc = createServiceClient();
  let jobId: string | null = null;

  try {
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const internalSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET') ?? '';
    const isInternalCall = !!token && (token === serviceKey || (!!internalSecret && token === internalSecret));

    // Resolve the caller's identity BEFORE reading any rows, so an unauthenticated
    // caller holding only the publishable key cannot probe which ids exist by
    // telling a 404 apart from a 403.
    let callerId: string | null = null;
    if (!isInternalCall) {
      const userClient = createUserClient(authHeader);
      const { data: { user }, error: authErr } = await userClient.auth.getUser();
      if (authErr || !user) return json({ error: 'Unauthorized' }, 401);
      callerId = user.id;
    }

    const body = await req.json().catch(() => ({}));
    const assetId = typeof body.standalone_asset_id === 'string' ? body.standalone_asset_id : '';
    const onlyIndex = typeof body.only_index === 'number' ? body.only_index : null;
    jobId = typeof body.job_id === 'string' ? body.job_id : null;
    if (!assetId || !UUID_RE.test(assetId)) return json({ error: 'standalone_asset_id is required' }, 400);

    const { data: asset } = await svc
      .from('standalone_assets')
      .select('id, user_id, asset_type, status')
      .eq('id', assetId)
      .maybeSingle();
    if (!asset) return json({ error: 'Asset not found' }, 404);
    const ownerId: string = asset.user_id;

    if (isInternalCall) {
      if (!jobId) return json({ error: 'Internal call requires job_id' }, 400);
      const { data: job } = await svc
        .from('automation_jobs')
        .select('id, user_id, job_type, payload')
        .eq('id', jobId)
        .maybeSingle();
      const payloadAssetId = (job?.payload as Record<string, unknown> | null)?.standalone_asset_id;
      if (!job || job.job_type !== 'standalone_asset_image' || job.user_id !== ownerId || payloadAssetId !== assetId) {
        return json({ error: 'Forbidden' }, 403);
      }
    } else if (callerId !== ownerId) {
      return json({ error: 'Forbidden' }, 403);
    }

    let query = svc
      .from('standalone_asset_images')
      .select('id, variation_index, prompt, status, file_path')
      .eq('standalone_asset_id', assetId)
      .order('variation_index', { ascending: true })
      .limit(IMAGE_LIMITS.MAX_VARIATIONS);
    if (onlyIndex !== null) query = query.eq('variation_index', onlyIndex);
    const { data: rows } = await query;
    const images = rows ?? [];
    if (images.length === 0) return json({ ok: true, processed: 0, success: 0, failure: 0 });

    const apiKey = Deno.env.get('LEONARDO_API_KEY');
    if (!apiKey) throw new Error('Image generation is not configured');

    const { data: styleSetting } = await svc
      .from('app_settings')
      .select('value')
      .eq('key', 'leonardo_style_id')
      .maybeSingle();
    const styleId: string =
      (typeof styleSetting?.value === 'string'
        ? styleSetting.value
        : (styleSetting?.value as any)?.value) ?? '111dc692-d470-4eec-b791-3475abac4c46';

    let success = 0;
    let failure = 0;
    let processed = 0;

    for (const img of images) {
      // Idempotent: a completed variation is never redone unless targeted.
      if (img.status === 'completed' && img.file_path && onlyIndex === null) {
        success++;
        continue;
      }
      processed++;

      await svc.from('standalone_asset_images')
        .update({ status: 'generating', error_message: null })
        .eq('id', img.id);

      try {
        const prompt = `Generate an image: ${String(img.prompt ?? '').slice(0, IMAGE_LIMITS.PROMPT_MAX_CHARS)}`;
        const { bytes, format } = await requestImageBytes(apiKey, styleId, prompt);

        const filePath = `${ownerId}/standalone-assets/${assetId}/v${img.variation_index}-${Date.now()}.${format}`;
        const { error: upErr } = await svc.storage
          .from(IMAGE_LIMITS.BUCKET)
          .upload(filePath, bytes, { contentType: `image/${format}`, upsert: true });
        if (upErr) throw upErr;

        await svc.from('standalone_asset_images').update({
          status: 'completed',
          file_path: filePath,
          mime_type: `image/${format}`,
          width: 1024,
          height: 1024,
          error_message: null,
        }).eq('id', img.id);
        success++;
        await sleep(1500);
      } catch (e) {
        failure++;
        await svc.from('standalone_asset_images').update({
          status: 'failed',
          error_message: errMsg(e).slice(0, 500),
        }).eq('id', img.id);
        await svc.from('generation_logs').insert({
          user_id: ownerId,
          campaign_id: null,
          automation_job_id: jobId,
          level: 'warn',
          event_type: 'standalone_asset_image_failed',
          message: `Standalone asset image generation failed for variation ${img.variation_index}`,
          metadata: { standalone_asset_id: assetId, variation_index: img.variation_index, error: errMsg(e).slice(0, 300) },
        });
      }
    }

    await svc.from('generation_logs').insert({
      user_id: ownerId,
      campaign_id: null,
      automation_job_id: jobId,
      level: failure > 0 && success === 0 ? 'error' : 'info',
      event_type: 'standalone_asset_images_done',
      message: `Standalone asset images finished — ${success} succeeded, ${failure} failed`,
      metadata: { standalone_asset_id: assetId, processed, asset_type: asset.asset_type },
    });

    if (failure > 0 && success === 0) {
      return json({ error: 'All image generations failed', success, failure }, 500);
    }
    return json({ ok: true, processed, success, failure });
  } catch (e) {
    console.error('generate-standalone-asset-images error:', e);
    if (jobId) {
      try {
        await svc.from('automation_jobs')
          .update({ last_error: errMsg(e).slice(0, 500) })
          .eq('id', jobId);
      } catch { /* best effort */ }
    }
    return json({ error: errMsg(e) || 'Image generation failed' }, 500);
  }
});
