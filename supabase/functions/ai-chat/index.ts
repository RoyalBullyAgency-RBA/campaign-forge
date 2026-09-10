// Standalone AI Chat — durable conversational + structured-generation backend.
//
// Campaign-free by design: no campaign_id is accepted and no campaign row is
// ever created. All persistence lives in the ai_chat_* tables from Phase 1.
//
// Request (POST JSON):
//   conversation_id?:      uuid | null
//   message:               string (1..8000 chars, required)
//   response_mode?:        'auto' | 'text' | 'asset'   (default 'auto')
//   requested_asset_type?: canonical asset type | null (overrides inference)
//   avatar_id?/product_id?/brand_kit_id?: uuid | null  (optional context)
//   attachment_ids?:       uuid[] (must belong to the same conversation)
//   client_request_id?:    string (idempotency key, unique per conversation)
//   title?:                string (optional title for a brand-new conversation)
//
// Response: SSE stream (text/event-stream) with `data: {...}` lines:
//   { type: 'meta', conversation_id, user_message_id, assistant_message_id }
//   { type: 'status', status: 'generating' | 'validating' | 'retrying' }
//   { type: 'delta', text }                     (text mode only)
//   { type: 'done', mode: 'text'|'asset', message: {...} }
//   { type: 'error', message }                  (sanitized)
// The database is authoritative: the assistant row is written by a task that
// keeps running if the client disconnects, and stale placeholders are reaped.

import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders,
  errorResponse,
  createServiceClient,
  createUserClient,
  sanitizeUpstreamError,
  getSchemaTemplate,
  fetchPrompts,
  interpolatePrompt,
} from '../_shared/utils.ts';
import { validateAgainstSchema, extractJson, structuredToText } from '../_shared/assetSchemas.ts';
import { kickWorker } from '../_shared/kickWorker.ts';
import {
  STANDALONE_ASSET_TYPES,
  isCanonicalAssetType,
  LIMITS,
  CHAT_MODEL,
  INTENT_MODEL,
  buildStandaloneContext,
  buildHistoryMessages,
  logChatEvent,
  extractChatImagePrompts,
  type HistoryRow,
} from '../_shared/standaloneChat.ts';


const GATEWAY = 'https://ai.gateway.lovable.dev/v1/chat/completions';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const DEFAULT_TEXT_SYSTEM_PROMPT = `You are a senior marketing strategist inside the Anchor Campaign Generator app.

You are in ORDINARY CONVERSATION mode. Answer the user's question directly, helpfully and concisely in markdown. Give practical marketing advice, critique, explanations and short examples.

Rules:
- Use the optional context below only when it is relevant. It may be empty.
- Never invent statistics, testimonials, certifications, prices, results or claims that are not supplied in the context. If a factual detail is missing, say so or ask for it.
- If the user's request is missing something essential to answer well, ask one focused clarifying question instead of guessing.
- Do NOT produce a full structured deliverable here. If the user clearly wants a finished asset, tell them you can generate it and name the asset type.
- This conversation is NOT attached to a campaign. Never claim it belongs to a campaign.

OPTIONAL CONTEXT:
{{context}}`;

const DEFAULT_ASSET_SYSTEM_PROMPT = `You are a professional marketing content generator producing a single structured deliverable.

Return ONLY one valid JSON object matching the schema given by the user turn. No prose, no markdown, no code fences. Fill every string field with high-quality, specific content — never leave a field empty, and never add or remove keys.

Rules:
- Use the optional context below when relevant. It may be empty; write sensible, general-purpose marketing copy in that case.
- Never fabricate statistics, testimonials, awards, prices or guarantees that are not in the context.
- The schema contains a "campaign_name" compatibility field. Fill it with the working title provided. It is only a label — this deliverable does NOT belong to a campaign, so never reference "the campaign" in copy unless the user asked for campaign-style language.

OPTIONAL CONTEXT:
{{context}}`;

function sse(data: unknown): Uint8Array {
  return new TextEncoder().encode(`data: ${JSON.stringify(data)}\n\n`);
}

function getErrorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

async function callGateway(
  messages: Array<{ role: string; content: string }>,
  model: string,
  maxTokens: number,
  stream = false,
): Promise<Response> {
  const key = Deno.env.get('LOVABLE_API_KEY');
  if (!key) throw new Error('AI is not configured. Please contact support.');
  const res = await fetch(GATEWAY, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ model, messages, temperature: 0.7, max_tokens: maxTokens, stream }),
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(sanitizeUpstreamError(res.status, text, 'AI request failed. Please try again.'));
  }
  return res;
}

async function callGatewayText(
  messages: Array<{ role: string; content: string }>,
  model: string,
  maxTokens: number,
): Promise<string> {
  const res = await callGateway(messages, model, maxTokens, false);
  const json = await res.json();
  return json.choices?.[0]?.message?.content ?? '';
}

/** Decide between conversation and deliverable when response_mode = 'auto'. */
async function inferIntent(
  message: string,
  recent: Array<{ role: string; content: string }>,
): Promise<{ mode: 'text' | 'asset'; assetType: string | null; ambiguous: boolean }> {
  const tail = recent.slice(-4).map((m) => `${m.role}: ${m.content.slice(0, 400)}`).join('\n');
  const prompt = `Classify the user's latest marketing request.

Canonical asset types:
${STANDALONE_ASSET_TYPES.join(', ')}

Recent conversation:
${tail || '(none)'}

Latest user message:
"""${message.slice(0, 2000)}"""

Answer with ONLY this JSON object:
{"mode":"text"|"asset","asset_type":<one canonical type or null>,"confident":true|false}

Choose "asset" ONLY when the user clearly asks you to produce a finished marketing deliverable that maps to exactly one canonical type. Choose "text" for questions, advice, critique, brainstorming, edits to previous chat text, or anything conversational. Set "confident" to false when the user wants a deliverable but the type is unclear or could be two or more types.`;

  try {
    const raw = await callGatewayText(
      [{ role: 'user', content: prompt }],
      INTENT_MODEL,
      300,
    );
    const { parsed } = extractJson(raw);
    const obj = (parsed ?? {}) as Record<string, unknown>;
    const mode = obj.mode === 'asset' ? 'asset' : 'text';
    const assetType = isCanonicalAssetType(obj.asset_type) ? obj.asset_type : null;
    const confident = obj.confident !== false;
    if (mode === 'asset' && (!assetType || !confident)) {
      return { mode: 'text', assetType: null, ambiguous: true };
    }
    return { mode, assetType, ambiguous: false };
  } catch (e) {
    console.error('inferIntent failed, defaulting to text:', getErrorMessage(e));
    return { mode: 'text', assetType: null, ambiguous: false };
  }
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });
  if (req.method !== 'POST') return errorResponse('Method not allowed', 405);

  let svc: ReturnType<typeof createServiceClient>;
  let userId = '';

  try {
    // ---------------------------------------------------------- auth
    const authHeader = req.headers.get('Authorization') ?? '';
    if (!authHeader.startsWith('Bearer ')) return errorResponse('Unauthorized', 401);
    const userClient = createUserClient(authHeader);
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return errorResponse('Unauthorized', 401);
    userId = user.id;
    svc = createServiceClient();

    // ---------------------------------------------------------- input
    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') return errorResponse('Invalid JSON body', 400);

    const message = typeof body.message === 'string' ? body.message.trim() : '';
    if (!message) return errorResponse('message is required', 400);
    if (message.length > LIMITS.MESSAGE_MAX_CHARS) {
      return errorResponse(`message exceeds the ${LIMITS.MESSAGE_MAX_CHARS} character limit`, 400);
    }

    const responseMode = body.response_mode ?? 'auto';
    if (!['auto', 'text', 'asset'].includes(responseMode)) {
      return errorResponse('response_mode must be auto, text or asset', 400);
    }

    const requestedAssetType = body.requested_asset_type ?? null;
    if (requestedAssetType !== null && !isCanonicalAssetType(requestedAssetType)) {
      return errorResponse('requested_asset_type is not a canonical asset type', 400);
    }
    if (responseMode === 'asset' && !requestedAssetType) {
      return errorResponse('requested_asset_type is required when response_mode is asset', 400);
    }

    const conversationId = body.conversation_id ?? null;
    if (conversationId !== null && (typeof conversationId !== 'string' || !UUID_RE.test(conversationId))) {
      return errorResponse('conversation_id must be a uuid', 400);
    }

    const attachmentIds: string[] = Array.isArray(body.attachment_ids)
      ? body.attachment_ids.filter((v: unknown) => typeof v === 'string' && UUID_RE.test(v))
      : [];
    if (attachmentIds.length > LIMITS.ATTACHMENTS_MAX) {
      return errorResponse(`At most ${LIMITS.ATTACHMENTS_MAX} attachments per request`, 400);
    }

    const clientRequestId = typeof body.client_request_id === 'string' && body.client_request_id.trim()
      ? body.client_request_id.trim().slice(0, 128)
      : null;

    const optionalUuid = (v: unknown, name: string): string | null | undefined => {
      if (v === undefined) return undefined;
      if (v === null) return null;
      if (typeof v !== 'string' || !UUID_RE.test(v)) throw new Error(`${name} must be a uuid or null`);
      return v;
    };

    let avatarId: string | null | undefined;
    let productId: string | null | undefined;
    let brandKitId: string | null | undefined;
    try {
      avatarId = optionalUuid(body.avatar_id, 'avatar_id');
      productId = optionalUuid(body.product_id, 'product_id');
      brandKitId = optionalUuid(body.brand_kit_id, 'brand_kit_id');
    } catch (e) {
      return errorResponse(getErrorMessage(e), 400);
    }

    // -------------------------------------------------- conversation
    let convId: string;
    let conversation: Record<string, any>;

    if (conversationId) {
      // Ownership is enforced by RLS through the caller's own client.
      const { data: conv, error: convErr } = await userClient
        .from('ai_chat_conversations')
        .select('id, user_id, title, selected_avatar_id, selected_product_id, selected_brand_kit_id')
        .eq('id', conversationId)
        .maybeSingle();
      if (convErr || !conv) return errorResponse('Conversation not found', 404);
      convId = conv.id;
      conversation = conv;
    } else {
      const title = typeof body.title === 'string' && body.title.trim()
        ? body.title.trim().slice(0, LIMITS.TITLE_MAX_CHARS)
        : message.slice(0, 80);
      const { data: conv, error: createErr } = await userClient
        .from('ai_chat_conversations')
        .insert({ user_id: userId, title })
        .select('id, user_id, title, selected_avatar_id, selected_product_id, selected_brand_kit_id')
        .single();
      if (createErr || !conv) return errorResponse('Could not start a new chat', 400);
      convId = conv.id;
      conversation = conv;
    }

    // --------------------------------- idempotency (duplicate/retried send)
    if (clientRequestId) {
      const { data: existing } = await svc
        .from('ai_chat_messages')
        .select('id, created_at')
        .eq('conversation_id', convId)
        .eq('client_request_id', clientRequestId)
        .maybeSingle();
      if (existing) {
        // Return the assistant turn that belongs to that already-accepted send.
        const { data: assistant } = await svc
          .from('ai_chat_messages')
          .select('id, role, message_kind, content, asset_type, structured_content, generation_status, error_message, created_at')
          .eq('conversation_id', convId)
          .eq('role', 'assistant')
          .gte('created_at', existing.created_at)
          .order('created_at', { ascending: true })
          .limit(1)
          .maybeSingle();
        return new Response(
          JSON.stringify({
            duplicate: true,
            conversation_id: convId,
            user_message_id: existing.id,
            assistant_message: assistant ?? null,
          }),
          { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } },
        );
      }
    }

    // ---------------------- reap abandoned placeholders in this conversation
    const staleCutoff = new Date(Date.now() - LIMITS.STALE_PLACEHOLDER_MS).toISOString();
    await svc
      .from('ai_chat_messages')
      .update({
        generation_status: 'failed',
        error_message: 'Generation was interrupted. Please send the message again.',
      })
      .eq('conversation_id', convId)
      .eq('role', 'assistant')
      .in('generation_status', ['pending', 'generating'])
      .lt('created_at', staleCutoff);

    // ------------------------------------------- validate optional context
    const effectiveAvatarId = avatarId === undefined ? conversation.selected_avatar_id : avatarId;
    const effectiveProductId = productId === undefined ? conversation.selected_product_id : productId;
    const effectiveBrandKitId = brandKitId === undefined ? conversation.selected_brand_kit_id : brandKitId;

    let avatar: Record<string, unknown> | null = null;
    let product: Record<string, unknown> | null = null;
    let brandKit: Record<string, unknown> | null = null;

    // Read through the CALLER's client: RLS decides what they may see. Team
    // visibility is honoured where existing policies allow it, but reading a
    // team resource never changes ownership of this conversation.
    if (effectiveAvatarId) {
      const { data } = await userClient.from('avatars').select('*').eq('id', effectiveAvatarId).maybeSingle();
      if (!data) return errorResponse('Selected avatar is not accessible', 403);
      avatar = data;
    }
    if (effectiveProductId) {
      const { data } = await userClient.from('products').select('*').eq('id', effectiveProductId).maybeSingle();
      if (!data) return errorResponse('Selected product is not accessible', 403);
      product = data;
    }
    if (effectiveBrandKitId) {
      const { data } = await userClient
        .from('brand_kits')
        .select('id, name, tagline, voice_tone, colors, fonts, banned_words')
        .eq('id', effectiveBrandKitId)
        .maybeSingle();
      if (!data) return errorResponse('Selected brand kit is not accessible', 403);
      brandKit = data;
    }

    // Persist changed selections on the conversation (owner-scoped update).
    const selectionPatch: Record<string, unknown> = {};
    if (avatarId !== undefined && avatarId !== conversation.selected_avatar_id) selectionPatch.selected_avatar_id = avatarId;
    if (productId !== undefined && productId !== conversation.selected_product_id) selectionPatch.selected_product_id = productId;
    if (brandKitId !== undefined && brandKitId !== conversation.selected_brand_kit_id) selectionPatch.selected_brand_kit_id = brandKitId;
    if (Object.keys(selectionPatch).length > 0) {
      await userClient.from('ai_chat_conversations').update(selectionPatch).eq('id', convId);
    }

    let attachments: Array<{ file_name: string; mime_type: string | null; extracted_text: string | null; extraction_status: string }> = [];
    if (attachmentIds.length > 0) {
      const { data } = await userClient
        .from('ai_chat_attachments')
        .select('id, conversation_id, file_name, mime_type, extracted_text, extraction_status')
        .in('id', attachmentIds);
      const rows = data ?? [];
      if (rows.length !== attachmentIds.length || rows.some((r: any) => r.conversation_id !== convId)) {
        return errorResponse('One or more attachments do not belong to this conversation', 403);
      }
      attachments = rows as any;
    }

    const ctx = buildStandaloneContext({ avatar, product, brandKit, attachments });

    // ------------------------------------------- persist the user message
    const { data: userMsg, error: userMsgErr } = await svc
      .from('ai_chat_messages')
      .insert({
        conversation_id: convId,
        role: 'user',
        message_kind: 'text',
        content: message,
        generation_status: 'completed',
        client_request_id: clientRequestId,
      })
      .select('id')
      .single();
    if (userMsgErr || !userMsg) return errorResponse('Could not save your message', 500);

    // ------------------------------------------------- bounded history
    const { data: historyRows } = await svc
      .from('ai_chat_messages')
      .select('role, message_kind, content, asset_type, generation_status, created_at')
      .eq('conversation_id', convId)
      .neq('id', userMsg.id)
      .order('created_at', { ascending: true })
      .limit(200);
    const history = buildHistoryMessages((historyRows ?? []) as HistoryRow[]);

    // ------------------------------------------------------ intent
    let mode: 'text' | 'asset' = 'text';
    let assetType: string | null = null;
    let ambiguous = false;

    if (responseMode === 'asset') {
      mode = 'asset';
      assetType = requestedAssetType;
    } else if (requestedAssetType) {
      // requested_asset_type always overrides inference
      mode = 'asset';
      assetType = requestedAssetType;
    } else if (responseMode === 'auto') {
      const inferred = await inferIntent(message, [...history, { role: 'user', content: message }]);
      mode = inferred.mode;
      assetType = inferred.assetType;
      ambiguous = inferred.ambiguous;
    }

    // ------------------------------- durable assistant placeholder row
    const { data: placeholder, error: placeholderErr } = await svc
      .from('ai_chat_messages')
      .insert({
        conversation_id: convId,
        role: 'assistant',
        message_kind: 'text',
        content: '',
        generation_status: 'generating',
      })
      .select('id')
      .single();
    if (placeholderErr || !placeholder) return errorResponse('Could not start generation', 500);
    const assistantId: string = placeholder.id;

    const promptsMap = await fetchPrompts(svc);

    // --------------------------------------------------------- stream
    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();

    const write = async (payload: unknown) => {
      try { await writer.write(sse(payload)); } catch { /* client gone; keep working */ }
    };

    const failMessage = async (msg: string, meta?: Record<string, unknown>) => {
      await svc.from('ai_chat_messages').update({
        generation_status: 'failed',
        message_kind: 'text',
        asset_type: null,
        structured_content: null,
        content: '',
        error_message: msg.slice(0, 500),
      }).eq('id', assistantId);
      await logChatEvent(svc, {
        userId,
        level: 'warn',
        eventType: 'standalone_chat_failed',
        message: msg,
        metadata: { conversation_id: convId, assistant_message_id: assistantId, ...(meta ?? {}) },
      });
      await write({ type: 'error', message: msg });
    };

    (async () => {
      try {
        await write({
          type: 'meta',
          conversation_id: convId,
          user_message_id: userMsg.id,
          assistant_message_id: assistantId,
          mode,
          asset_type: assetType,
        });
        await write({ type: 'status', status: 'generating' });

        if (mode === 'text') {
          // ---------------------------------------------- TEXT MODE
          const dbPrompt = promptsMap['standalone_chat_system'];
          let systemPrompt = (dbPrompt?.system_prompt ?? DEFAULT_TEXT_SYSTEM_PROMPT);
          systemPrompt = interpolatePrompt(systemPrompt.replace(/\{\{\s*context\s*\}\}/g, ctx.section), {
            context: ctx.section,
          });
          if (ambiguous) {
            systemPrompt += `\n\nIMPORTANT: The user appears to want a finished deliverable, but the exact asset type is unclear. Do NOT guess. Briefly ask which of these they want, naming only the plausible ones: ${STANDALONE_ASSET_TYPES.join(', ')}.`;
          }
          if (ctx.bannedWords.length > 0) {
            systemPrompt += `\n\nBanned words that must never appear: ${ctx.bannedWords.join(', ')}.`;
          }

          const messages = [
            { role: 'system', content: systemPrompt },
            ...history,
            { role: 'user', content: message },
          ];

          const res = await callGateway(messages, CHAT_MODEL, 4096, true);
          const reader = res.body!.getReader();
          const decoder = new TextDecoder();
          let buffer = '';
          let full = '';

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            let nl: number;
            while ((nl = buffer.indexOf('\n')) !== -1) {
              const line = buffer.slice(0, nl).trim();
              buffer = buffer.slice(nl + 1);
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (payload === '[DONE]') continue;
              try {
                const delta = JSON.parse(payload)?.choices?.[0]?.delta?.content;
                if (typeof delta === 'string' && delta) {
                  full += delta;
                  await write({ type: 'delta', text: delta });
                }
              } catch { /* ignore keepalives / partial frames */ }
            }
          }

          if (!full.trim()) {
            await failMessage('The AI returned an empty response. Please try again.');
            return;
          }

          await svc.from('ai_chat_messages').update({
            message_kind: 'text',
            content: full,
            generation_status: 'completed',
            error_message: null,
          }).eq('id', assistantId);

          await logChatEvent(svc, {
            userId,
            eventType: 'standalone_chat_text_completed',
            message: 'Standalone chat text reply generated',
            metadata: { conversation_id: convId, assistant_message_id: assistantId, chars: full.length, context: ctx.stats },
          });

          await write({
            type: 'done',
            mode: 'text',
            message: { id: assistantId, message_kind: 'text', content: full, generation_status: 'completed' },
          });
          return;
        }

        // --------------------------------------------- ASSET MODE
        const type = assetType!;
        await svc.from('ai_chat_messages').update({ message_kind: 'asset', asset_type: type }).eq('id', assistantId);

        const workingTitle = (conversation.title as string) || message.slice(0, 80) || 'Standalone deliverable';
        // ad_copy / metadata templates are channel-driven; standalone chats have
        // no campaign channel mix, so use a sensible default set.
        const channels = ['Facebook', 'Instagram', 'Email', 'Google Ads'];
        const schemaTemplate = getSchemaTemplate(type, workingTitle, channels);

        const dbAssetPrompt = promptsMap['standalone_chat_asset_system'] ?? promptsMap['standalone_chat_system'];
        let systemPrompt = dbAssetPrompt?.system_prompt
          ? dbAssetPrompt.system_prompt.replace(/\{\{\s*context\s*\}\}/g, ctx.section)
          : DEFAULT_ASSET_SYSTEM_PROMPT.replace(/\{\{\s*context\s*\}\}/g, ctx.section);
        systemPrompt = `${systemPrompt}\n\nWORKING TITLE (use for the campaign_name compatibility field): ${workingTitle}`;
        if (ctx.bannedWords.length > 0) {
          systemPrompt += `\n\nBanned words that must never appear: ${ctx.bannedWords.join(', ')}.`;
        }

        const userPrompt = `The user asked:
"""${message}"""

Produce a "${type}" deliverable that satisfies that request.

Return ONLY valid JSON matching this exact schema (same keys, filled in):
${schemaTemplate}`;

        const baseMessages = [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: userPrompt },
        ];

        const maxTokens = ['campaign_brief', 'landing_page_copy', 'blog_post', 'cta_variations'].includes(type)
          ? 8192
          : 4096;

        let attemptMessages = [...baseMessages];
        let validated: Record<string, unknown> | null = null;
        let lastErrors: string[] = [];

        for (let attempt = 0; attempt <= LIMITS.ASSET_VALIDATION_RETRIES; attempt++) {
          if (attempt > 0) await write({ type: 'status', status: 'retrying' });
          const raw = await callGatewayText(attemptMessages, CHAT_MODEL, maxTokens);
          await write({ type: 'status', status: 'validating' });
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
          // Never store malformed structured_content as a completed asset.
          await failMessage(
            "I couldn't produce a valid deliverable for that request. Please rephrase or try a different asset type.",
            { asset_type: type, validation_errors: lastErrors.slice(0, 10) },
          );
          return;
        }

        const textContent = structuredToText(type, validated);
        await svc.from('ai_chat_messages').update({
          message_kind: 'asset',
          asset_type: type,
          structured_content: validated,
          content: textContent,
          generation_status: 'completed',
          error_message: null,
        }).eq('id', assistantId);

        await logChatEvent(svc, {
          userId,
          eventType: 'standalone_chat_asset_completed',
          message: `Standalone ${type} deliverable generated`,
          metadata: { conversation_id: convId, assistant_message_id: assistantId, asset_type: type, context: ctx.stats },
        });

        // -------------------------------- durable async image generation
        // Text is already saved; images are queued and finished by the worker
        // so a client disconnect never loses or duplicates them.
        const imagePrompts = extractChatImagePrompts(type, validated);
        let imagesQueued = 0;
        if (imagePrompts.length > 0) {
          const { error: imgInsertErr } = await svc
            .from('ai_chat_message_images')
            .upsert(
              imagePrompts.map((prompt, index) => ({
                message_id: assistantId,
                variation_index: index,
                prompt,
                status: 'queued',
              })),
              { onConflict: 'message_id,variation_index', ignoreDuplicates: true },
            );
          if (imgInsertErr) {
            console.error('failed to queue chat images:', imgInsertErr);
          } else {
            imagesQueued = imagePrompts.length;
            // Idempotency key is the message id, so a retry can never
            // enqueue the same image work twice.
            const { data: job } = await svc
              .from('automation_jobs')
              .upsert(
                {
                  user_id: userId,
                  campaign_id: null,
                  job_type: 'ai_chat_image',
                  payload: { message_id: assistantId },
                  status: 'queued',
                  idempotency_key: `ai_chat_image:${assistantId}`,
                  run_after: new Date().toISOString(),
                },
                { onConflict: 'job_type,idempotency_key', ignoreDuplicates: true },
              )
              .select('id')
              .maybeSingle();
            kickWorker({ supabase: svc, userId, jobId: job?.id ?? null });
            await logChatEvent(svc, {
              userId,
              eventType: 'standalone_chat_images_queued',
              message: `Queued ${imagesQueued} image(s) for standalone ${type}`,
              metadata: { conversation_id: convId, assistant_message_id: assistantId, count: imagesQueued },
            });
          }
        }

        await write({
          type: 'done',
          mode: 'asset',
          images_queued: imagesQueued,
          message: {
            id: assistantId,
            message_kind: 'asset',
            asset_type: type,
            content: textContent,
            structured_content: validated,
            generation_status: 'completed',
          },
        });

      } catch (e) {
        console.error('ai-chat generation error:', e);
        await failMessage(getErrorMessage(e) || 'Something went wrong. Please try again.');
      } finally {
        try { await writer.close(); } catch { /* already closed */ }
      }
    })();

    return new Response(readable, {
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'X-Conversation-Id': convId,
      },
    });
  } catch (e) {
    console.error('ai-chat error:', e);
    return errorResponse('Something went wrong. Please try again.', 500);
  }
});
