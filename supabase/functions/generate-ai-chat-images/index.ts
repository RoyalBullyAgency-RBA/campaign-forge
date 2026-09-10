// Standalone AI Chat — durable image generation worker (Phase 3).
//
// Invoked by automation-worker for `ai_chat_image` jobs, or directly by the
// owner to retry a single failed variation. Never trusts request ownership:
// internal calls are proven through the job row, user calls through their JWT.
//
// Request (POST JSON):
//   message_id: uuid (ai_chat_messages.id, must be a completed asset message)
//   only_index?: number  (regenerate a single variation)
//   job_id?: string      (internal calls)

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
    createData.generate?.generationId ??
    createData.sdGenerationJob?.generationId ??
    createData.generationId ??
    createData.id;
  if (!generationId) throw new Error('Image provider did not return a generation id');

  let imageUrl: string | null = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    await sleep(3000);
    const pollRes = await fetch(
      `https://cloud.leonardo.ai/api/rest/v1/generations/${generationId}`,
      { headers: { Authorization: `Bearer ${apiKey}`, Accept: 'application/json' } },
    );
    if (!pollRes.ok) continue;
    const pollData = await pollRes.json();
    const gen = pollData.generations_by_pk;
    if (gen?.status === 'COMPLETE') {
      const images: Array<{ url: string }> = gen?.generated_images ?? [];
      if (images.length > 0) {
        imageUrl = images[0].url;
        break;
      }
    }
    if (gen?.status === 'FAILED') throw new Error('Image generation failed');
  }
  if (!imageUrl) throw new Error('Image generation timed out');

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Failed to download generated image: ${imgRes.status}`);
  const contentType = imgRes.headers.get('content-type') ?? 'image/png';
  const format = contentType.includes('jpeg') || contentType.includes('jpg')
    ? 'jpg'
    : contentType.includes('webp')
      ? 'webp'
      : 'png';
  return { bytes: new Uint8Array(await imgRes.arrayBuffer()), format };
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
    const messageId = typeof body.message_id === 'string' ? body.message_id : '';
    const onlyIndex = typeof body.only_index === 'number' ? body.only_index : null;
    jobId = typeof body.job_id === 'string' ? body.job_id : null;
    if (!messageId || !UUID_RE.test(messageId)) return json({ error: 'message_id is required' }, 400);

    // The message and its owning conversation are the source of truth.
    const { data: msg } = await svc
      .from('ai_chat_messages')
      .select('id, conversation_id, message_kind, asset_type, generation_status')
      .eq('id', messageId)
      .maybeSingle();
    if (!msg) return json({ error: 'Message not found' }, 404);

    const { data: conv } = await svc
      .from('ai_chat_conversations')
      .select('id, user_id')
      .eq('id', msg.conversation_id)
      .maybeSingle();
    if (!conv) return json({ error: 'Conversation not found' }, 404);
    const ownerId: string = conv.user_id;

    if (isInternalCall) {
      if (!jobId) return json({ error: 'Internal call requires job_id' }, 400);
      const { data: job } = await svc
        .from('automation_jobs')
        .select('id, user_id, job_type, payload')
        .eq('id', jobId)
        .maybeSingle();
      const payloadMessageId = (job?.payload as Record<string, unknown> | null)?.message_id;
      if (!job || job.job_type !== 'ai_chat_image' || job.user_id !== ownerId || payloadMessageId !== messageId) {
        return json({ error: 'Forbidden' }, 403);
      }
    } else if (callerId !== ownerId) {
      return json({ error: 'Forbidden' }, 403);
    }

    if (msg.message_kind !== 'asset' || msg.generation_status !== 'completed') {
      return json({ error: 'Only completed deliverables can have images' }, 400);
    }

    // Image rows were created up-front by ai-chat; this worker only fulfils them.
    let query = svc
      .from('ai_chat_message_images')
      .select('id, variation_index, prompt, status, file_path')
      .eq('message_id', messageId)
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
      // Idempotent: never redo a completed variation unless explicitly targeted.
      if (img.status === 'completed' && img.file_path && onlyIndex === null) {
        success++;
        continue;
      }
      processed++;

      await svc.from('ai_chat_message_images')
        .update({ status: 'generating', error_message: null })
        .eq('id', img.id);

      try {
        const prompt = `Generate an image: ${String(img.prompt ?? '').slice(0, IMAGE_LIMITS.PROMPT_MAX_CHARS)}`;
        const { bytes, format } = await requestImageBytes(apiKey, styleId, prompt);

        const filePath = `${ownerId}/chat-images/${messageId}/v${img.variation_index}.${format}`;
        const { error: upErr } = await svc.storage
          .from(IMAGE_LIMITS.BUCKET)
          .upload(filePath, bytes, { contentType: `image/${format}`, upsert: true });
        if (upErr) throw upErr;

        await svc.from('ai_chat_message_images').update({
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
        await svc.from('ai_chat_message_images').update({
          status: 'failed',
          error_message: errMsg(e).slice(0, 500),
        }).eq('id', img.id);
        await svc.from('generation_logs').insert({
          user_id: ownerId,
          campaign_id: null,
          automation_job_id: jobId,
          level: 'warn',
          event_type: 'standalone_chat_image_failed',
          message: `Chat image generation failed for variation ${img.variation_index}`,
          metadata: { message_id: messageId, variation_index: img.variation_index, error: errMsg(e).slice(0, 300) },
        });
      }
    }

    await svc.from('generation_logs').insert({
      user_id: ownerId,
      campaign_id: null,
      automation_job_id: jobId,
      level: failure > 0 && success === 0 ? 'error' : 'info',
      event_type: 'standalone_chat_images_done',
      message: `Chat images finished — ${success} succeeded, ${failure} failed`,
      metadata: { message_id: messageId, processed, asset_type: msg.asset_type },
    });

    // A partial failure is a real failure for the job so it can be retried.
    if (failure > 0 && success === 0) {
      return json({ error: 'All image generations failed', success, failure }, 500);
    }
    return json({ ok: true, processed, success, failure });
  } catch (e) {
    console.error('generate-ai-chat-images error:', e);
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
