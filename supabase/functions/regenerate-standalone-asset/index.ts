// Standalone Assets — dedicated regeneration endpoint (Phase 6).
//
// Regenerates a Standalone Asset in place *as a new version*. It never touches
// campaigns, never invents a campaign_id, and never overwrites version history:
// the commit goes through public.standalone_asset_commit_version, which snapshots
// the previous state before bumping version_number.
//
// Request (POST JSON, user JWT required):
//   asset_id: uuid
//   user_instructions?: string   (optional steer for this regeneration)

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders,
  jsonResponse,
  errorResponse,
  createServiceClient,
  createUserClient,
  sanitizeUpstreamError,
  fetchPrompts,
} from '../_shared/utils.ts';
import {
  validateAgainstSchema,
  extractJson,
  structuredToText,
  getSchemaTemplate,
} from '../_shared/assetSchemas.ts';
import { kickWorker } from '../_shared/kickWorker.ts';
import {
  LIMITS,
  CHAT_MODEL,
  buildStandaloneContext,
  logChatEvent,
  extractChatImagePrompts,
} from '../_shared/standaloneChat.ts';

const GATEWAY = 'https://ai.gateway.lovable.dev/v1/chat/completions';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_SYSTEM_PROMPT = `You are a senior marketing strategist inside the Anchor Campaign Generator app.

Return ONLY one valid JSON object matching the schema given by the user turn. No prose, no markdown, no code fences. Fill every string field with high-quality, specific content — never leave a field empty, and never add or remove keys.

CONTEXT (may be empty — use only what is relevant):
{{context}}

Notes:
- The schema contains a "campaign_name" compatibility field. Fill it with the working title provided. It is only a label — this deliverable does NOT belong to a campaign, so never reference "the campaign" in copy unless asked.`;

function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function callGatewayText(
  messages: Array<{ role: string; content: string }>,
  maxTokens: number,
): Promise<string> {
  const apiKey = Deno.env.get('LOVABLE_API_KEY');
  if (!apiKey) throw new Error('AI is not configured');

  const res = await fetch(GATEWAY, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model: CHAT_MODEL, messages, max_tokens: maxTokens, stream: false }),
  });
  if (!res.ok) {
    const raw = await res.text();
    throw new Error(sanitizeUpstreamError(res.status, raw, 'The AI service is unavailable. Please try again.'));
  }
  const data = await res.json();
  return data?.choices?.[0]?.message?.content ?? '';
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
    const instructions = typeof body.user_instructions === 'string'
      ? body.user_instructions.slice(0, LIMITS.MESSAGE_MAX_CHARS).trim()
      : '';

    // Ownership is proven through the caller's own RLS-scoped read.
    const { data: asset, error: assetErr } = await userClient
      .from('standalone_assets')
      .select('id, user_id, asset_type, title, content, text_content, version_number, source_conversation_id')
      .eq('id', assetId)
      .eq('user_id', userId)
      .maybeSingle();
    if (assetErr) return errorResponse('Could not load the asset', 500);
    if (!asset) return errorResponse('Asset not found', 404);

    // ------------------------------------------------- optional source context
    // Only used when the originating conversation still exists and is the
    // caller's own. Standalone assets remain fully campaign-free.
    let ctx = buildStandaloneContext({ avatar: null, product: null, brandKit: null, attachments: [] });
    if (asset.source_conversation_id) {
      const { data: conv } = await userClient
        .from('ai_chat_conversations')
        .select('selected_avatar_id, selected_product_id, selected_brand_kit_id')
        .eq('id', asset.source_conversation_id)
        .eq('user_id', userId)
        .maybeSingle();
      if (conv) {
        const [avatarRes, productRes, kitRes] = await Promise.all([
          conv.selected_avatar_id
            ? userClient.from('avatars').select('*').eq('id', conv.selected_avatar_id).maybeSingle()
            : Promise.resolve({ data: null }),
          conv.selected_product_id
            ? userClient.from('products').select('*').eq('id', conv.selected_product_id).maybeSingle()
            : Promise.resolve({ data: null }),
          conv.selected_brand_kit_id
            ? userClient.from('brand_kits').select('*').eq('id', conv.selected_brand_kit_id).maybeSingle()
            : Promise.resolve({ data: null }),
        ]);
        ctx = buildStandaloneContext({
          avatar: (avatarRes as any).data ?? null,
          product: (productRes as any).data ?? null,
          brandKit: (kitRes as any).data ?? null,
          attachments: [],
        });
      }
    }

    // ------------------------------------------------------------- prompting
    const type = asset.asset_type as string;
    const workingTitle = asset.title || 'Standalone deliverable';
    const channels = ['Facebook', 'Instagram', 'Email', 'Google Ads'];
    const schemaTemplate = getSchemaTemplate(type, workingTitle, channels);

    const promptsMap = await fetchPrompts(svc);
    const dbPrompt = promptsMap['standalone_chat_asset_system'] ?? promptsMap['standalone_chat_system'];
    let systemPrompt = (dbPrompt?.system_prompt ?? DEFAULT_SYSTEM_PROMPT)
      .replace(/\{\{\s*context\s*\}\}/g, ctx.section);
    systemPrompt += `\n\nWORKING TITLE (use for the campaign_name compatibility field): ${workingTitle}`;
    if (ctx.bannedWords.length > 0) {
      systemPrompt += `\n\nBanned words that must never appear: ${ctx.bannedWords.join(', ')}.`;
    }

    const previous = JSON.stringify(asset.content ?? {}).slice(0, 12_000);
    const userPrompt = `Regenerate this "${type}" deliverable titled "${workingTitle}".

The current version (v${asset.version_number}) is:
${previous}

${instructions ? `Apply these instructions:\n"""${instructions}"""\n` : 'Produce a materially fresh, higher-quality take. Do not simply restate the current version.\n'}
Return ONLY valid JSON matching this exact schema (same keys, filled in):
${schemaTemplate}`;

    const baseMessages = [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userPrompt },
    ];
    const maxTokens = ['campaign_brief', 'landing_page_copy', 'blog_post', 'cta_variations'].includes(type)
      ? 8192
      : 4096;

    let attemptMessages = [...baseMessages];
    let validated: Record<string, unknown> | null = null;
    let lastErrors: string[] = [];

    for (let attempt = 0; attempt <= LIMITS.ASSET_VALIDATION_RETRIES; attempt++) {
      const raw = await callGatewayText(attemptMessages, maxTokens);
      const { parsed, error: parseError } = extractJson(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        const result = validateAgainstSchema(type, parsed);
        if (result.valid) {
          validated = parsed as Record<string, unknown>;
          break;
        }
        lastErrors = result.errors;
      } else {
        lastErrors = [parseError || 'Could not extract JSON from the AI response'];
      }
      attemptMessages = [
        ...baseMessages,
        { role: 'assistant', content: raw.slice(0, 20_000) },
        {
          role: 'user',
          content: `Your previous response was rejected:\n${lastErrors.join('\n')}\n\nReturn ONLY a corrected JSON object matching the schema exactly. No prose, no code fences.`,
        },
      ];
    }

    if (!validated) {
      // The existing version stays intact — a failed regeneration changes nothing.
      await logChatEvent(svc, {
        userId,
        level: 'warn',
        eventType: 'standalone_asset_regenerate_failed',
        message: `Regeneration of standalone ${type} produced no valid output`,
        metadata: { asset_id: assetId, validation_errors: lastErrors.slice(0, 10) },
      });
      return errorResponse('The AI could not produce a valid version. Your current version was left untouched.', 502);
    }

    const textContent = structuredToText(type, validated);

    // Atomic: snapshots the previous state, then bumps version_number.
    const { data: committed, error: commitErr } = await svc.rpc('standalone_asset_commit_version', {
      p_asset_id: assetId,
      p_content: validated,
      p_text_content: textContent,
      p_actor: userId,
      p_source: 'regenerated',
    });
    if (commitErr) throw commitErr;

    // ----------------------------------------- durable async image generation
    const imagePrompts = extractChatImagePrompts(type, validated);
    let imagesQueued = 0;
    const newVersion = (committed as any)?.version_number ?? asset.version_number + 1;

    if (imagePrompts.length > 0) {
      // Regenerated imagery replaces the previous variations for this asset.
      await svc.from('standalone_asset_images').delete().eq('standalone_asset_id', assetId);
      const { error: imgErr } = await svc.from('standalone_asset_images').insert(
        imagePrompts.map((prompt, index) => ({
          standalone_asset_id: assetId,
          variation_index: index,
          prompt,
          status: 'queued',
        })),
      );
      if (imgErr) {
        console.error('failed to queue standalone asset images:', imgErr);
      } else {
        imagesQueued = imagePrompts.length;
        // Version-scoped idempotency key: a retry of the same regeneration can
        // never enqueue duplicate image work.
        const { data: job } = await svc
          .from('automation_jobs')
          .upsert(
            {
              user_id: userId,
              campaign_id: null,
              job_type: 'standalone_asset_image',
              payload: { standalone_asset_id: assetId },
              status: 'queued',
              idempotency_key: `standalone_asset_image:${assetId}:v${newVersion}`,
              run_after: new Date().toISOString(),
            },
            { onConflict: 'job_type,idempotency_key', ignoreDuplicates: true },
          )
          .select('id')
          .maybeSingle();
        kickWorker({ supabase: svc, userId, jobId: job?.id ?? null });
      }
    }

    await logChatEvent(svc, {
      userId,
      eventType: 'standalone_asset_regenerated',
      message: `Standalone ${type} regenerated to v${newVersion}`,
      metadata: { asset_id: assetId, version: newVersion, images_queued: imagesQueued },
    });

    return jsonResponse({ ok: true, asset_id: assetId, version_number: newVersion, images_queued: imagesQueued });
  } catch (e) {
    console.error('regenerate-standalone-asset error:', e);
    return errorResponse(errMsg(e) || 'Regeneration failed', 500);
  }
});
