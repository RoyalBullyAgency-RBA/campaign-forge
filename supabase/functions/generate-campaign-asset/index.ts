import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, ASSET_TYPES, writeLog, logActivity, enqueueNotification, reconcileCampaignStatus,
  getSchemaTemplate,
  fetchPrompts, interpolatePrompt, buildPromptVars, buildContextFromVars,
  buildFileContextSection, loadBrandKit,

} from '../_shared/utils.ts';
import { assertInternalAuth } from '../_shared/internalAuth.ts';
import { validateAgainstSchema, structuredToText } from '../_shared/assetSchemas.ts';
import { loadPeopleProfileContext, PEOPLE_PROFILE_BLOCK_MESSAGE } from '../_shared/peopleProfileContext.ts';

const JSON_SYSTEM_PROMPT = `You are a professional marketing content generator. You MUST respond with ONLY valid JSON matching the exact schema provided. Do not include any text, markdown, or explanation outside the JSON object. Do not wrap the JSON in code fences. Every string field must be filled with high-quality, relevant content — never leave fields empty.`;

async function callOpenAI(messages: Array<{ role: string; content: string }>, maxTokens = 4096): Promise<string> {
  const LOVABLE_API_KEY = Deno.env.get('LOVABLE_API_KEY');
  if (!LOVABLE_API_KEY) throw new Error('LOVABLE_API_KEY is not configured');

  const response = await fetch('https://ai.gateway.lovable.dev/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${LOVABLE_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'google/gemini-3-flash-preview',
      messages,
      temperature: 0.7,
      max_tokens: maxTokens,
    }),
  });
  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`AI gateway error: ${response.status} — ${errorText}`);
  }
  const aiJson = await response.json();
  const rawContent = aiJson.choices?.[0]?.message?.content;
  if (!rawContent) throw new Error('AI gateway returned empty content');
  return rawContent;
}

const IMAGE_ASSET_TYPES = new Set([
  'ad_copy',
  'social_captions',
  'email_copy',
  'banner_graphics',
  'image_prompts',
  'landing_page_copy',
  'blog_post',
]);

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  try {
    const { job_id, job } = await req.json();
    if (!job) return errorResponse('job required');

    const supabase = createServiceClient();
    const payload = job.payload;
    const campaignId = payload.campaign_id ?? job.campaign_id;
    const versionNumber = payload.version_number ?? 1;
    const conversationHistory = payload.conversation_history ?? null;
    const userInstructions = payload.user_instructions ?? null;
    const targetAssetId = payload.asset_id ?? null;

    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*, avatars(*), products(*)')
      .eq('id', campaignId)
      .single();

    if (!campaign) throw new Error('Campaign not found');

    await supabase.from('campaigns').update({ status: 'generating' }).eq('id', campaignId);

    const avatar = campaign.avatars as any;
    const product = campaign.products as any;
    const channels = campaign.channel_mix as string[];

    const promptsMap = await fetchPrompts(supabase);
    const brandKit = await loadBrandKit(supabase, (campaign as any).brand_kit_id);
    const vars = buildPromptVars(campaign, avatar, product, channels, brandKit);
    let contextStr = buildContextFromVars(vars);


    // Inject avatar + product + team file context (reference-only, bounded)
    const fileCtx = await buildFileContextSection(supabase, campaign, avatar, product);
    if (fileCtx.section) {
      contextStr = `${contextStr}\n\n${fileCtx.section}`;
    }

    await writeLog(supabase, {
      userId: job.user_id, campaignId, jobId: job_id,
      eventType: 'file_context_injected',
      message: `File context: avatar used=${fileCtx.stats.avatar_file_count_used} (${fileCtx.stats.avatar_file_context_chars} chars), product used=${fileCtx.stats.product_file_count_used} (${fileCtx.stats.product_file_context_chars} chars), selected team=${fileCtx.stats.selected_team_file_count}/used=${fileCtx.stats.team_file_count_used} (${fileCtx.stats.team_file_context_chars} chars)`,
      metadata: fileCtx.stats as unknown as Record<string, unknown>,
    });



    let assetTypes: string[];
    if (payload.asset_types && Array.isArray(payload.asset_types) && payload.asset_types.length > 0) {
      assetTypes = payload.asset_types;
    } else if (payload.asset_type) {
      assetTypes = [payload.asset_type];
    } else {
      assetTypes = [...ASSET_TYPES];
    }

    let targetAssetType: string | null = null;
    for (const at of assetTypes) {
      const { data: existing } = await supabase.from('campaign_assets')
        .select('status')
        .eq('campaign_id', campaignId)
        .eq('asset_type', at)
        .eq('version_number', versionNumber)
        .maybeSingle();
      if (!existing || existing.status !== 'completed') {
        targetAssetType = at;
        break;
      }
    }

    if (!targetAssetType) {
      // All assets already completed
    } else {
      const assetType = targetAssetType;

      // ---- People Profile (Content Voice): pinned version only, bounded,
      // appended after campaign/Avatar/Product/Brand + file context.
      const voice = await loadPeopleProfileContext(supabase, campaign as any, assetType);
      if (voice.status === 'blocked') {
        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id, level: 'error',
          eventType: 'people_profile_blocked',
          message: `Content Voice unavailable (${voice.reason}) — generation stopped.`,
          metadata: { reason: voice.reason, people_profile_version_id: (campaign as any).people_profile_version_id },
        });
        throw new Error(PEOPLE_PROFILE_BLOCK_MESSAGE);
      }
      let voiceSection = '';
      if (voice.status === 'ok') {
        voiceSection = voice.section;
        contextStr = `${contextStr}\n\n${voiceSection}`;
        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'people_profile_context_injected',
          message: `Content Voice v${voice.stats.people_profile_version}: ${voice.stats.files_included.length} files, ${voice.stats.total_chars} chars (${voice.stats.mode}).`,
          metadata: voice.stats as unknown as Record<string, unknown>,
        });
      }
      vars.context = contextStr;

      await writeLog(supabase, {
        userId: job.user_id, campaignId, jobId: job_id,
        eventType: 'asset_generating', message: `Generating ${assetType}...`,
      });


      await supabase.from('campaign_assets')
        .update({ status: 'generating' })
        .eq('campaign_id', campaignId)
        .eq('asset_type', assetType)
        .eq('version_number', versionNumber);

      try {
        let content: string;
        let structuredData: Record<string, unknown> | null = null;
        let validationErrors: string[] | undefined;
        let savedHistory: Array<{ role: string; content: string }>;

        if (conversationHistory && Array.isArray(conversationHistory) && conversationHistory.length > 0) {
          // Regeneration with conversation history — include schema for structure reference
          const schemaTemplate = getSchemaTemplate(assetType, campaign.name, channels);

          let regenMessage: string;
          if (userInstructions) {
            regenMessage = `Please regenerate this content with the following changes: ${userInstructions}

Keep the same format and structure. Return ONLY valid JSON matching this exact schema:
${schemaTemplate}

Fill in ALL fields with high-quality content reflecting the requested changes. Do not add or remove any keys.`;
          } else {
            regenMessage = `Generate a completely new variation of the above content. Use fresh angles, hooks, and wording. Do not repeat previous content.

Return ONLY valid JSON matching this exact schema:
${schemaTemplate}

Fill in ALL fields with high-quality content. Do not add or remove any keys.`;
          }

          const messages = [
            ...conversationHistory,
            ...(voiceSection ? [{ role: 'user', content: voiceSection }] : []),
            { role: 'user', content: regenMessage },
          ];

          const regenMaxTokens = ['campaign_brief', 'landing_page_copy', 'blog_post', 'cta_variations'].includes(assetType) ? 8192 : 4096;
          const rawContent = await callOpenAI(messages, regenMaxTokens);

          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(rawContent);
          } catch {
            console.error("generate-campaign-asset: regen AI did not return valid JSON:", rawContent?.slice(0, 200));
            throw new Error("AI returned invalid JSON during regen — please retry");
          }
          const validation = validateAgainstSchema(assetType, parsed);
          structuredData = parsed as Record<string, unknown>;
          content = structuredToText(assetType, structuredData);
          validationErrors = validation.valid ? undefined : validation.errors;

          savedHistory = [
            ...messages,
            { role: 'assistant', content: rawContent },
          ];
        } else {
          // Fresh generation — use structured JSON mode
          const dbPrompt = promptsMap[assetType];
          const schemaTemplate = getSchemaTemplate(assetType, campaign.name, channels);

          let userPrompt: string;
          if (dbPrompt) {
            userPrompt = interpolatePrompt(dbPrompt.user_prompt, vars);
            userPrompt += `\n\nYou MUST return your response as valid JSON matching this exact schema:\n${schemaTemplate}\n\nFill in all empty string fields with high-quality content. Do not add or remove any keys.`;
          } else {
            userPrompt = buildAssetPrompt(assetType, contextStr, schemaTemplate);
          }

          const assetSystemPrompt = dbPrompt?.system_prompt ?? JSON_SYSTEM_PROMPT;
          const maxTokens = ['campaign_brief', 'landing_page_copy', 'blog_post', 'cta_variations'].includes(assetType) ? 8192 : 4096;
          const expectedSchema = schemaTemplate;

          const initialMessages = [
            { role: 'system', content: assetSystemPrompt },
            { role: 'user', content: userPrompt },
          ];

          let rawContent = await callOpenAI(initialMessages, maxTokens);
          let parsed: Record<string, unknown>;
          try {
            parsed = JSON.parse(rawContent);
          } catch {
            console.error("generate-campaign-asset: initial AI did not return valid JSON:", rawContent?.slice(0, 200));
            throw new Error("AI returned invalid JSON — please retry");
          }
          let validation = validateAgainstSchema(assetType, parsed);

          if (!validation.valid) {
            const retryMessages = [
              ...initialMessages,
              { role: 'assistant', content: rawContent },
              { role: 'user', content: 'The previous response did not match the required schema. Please retry and return only valid JSON matching this schema: ' + JSON.stringify(expectedSchema) },
            ];
            rawContent = await callOpenAI(retryMessages, maxTokens);
            try {
              parsed = JSON.parse(rawContent);
            } catch {
              console.error("generate-campaign-asset: retry AI did not return valid JSON:", rawContent?.slice(0, 200));
              throw new Error("AI returned invalid JSON on retry — please retry");
            }
            validation = validateAgainstSchema(assetType, parsed);
          }

          structuredData = parsed as Record<string, unknown>;
          content = structuredToText(assetType, structuredData);
          validationErrors = validation.valid ? undefined : validation.errors;

          savedHistory = [
            { role: 'system', content: assetSystemPrompt },
            { role: 'user', content: userPrompt },
            { role: 'assistant', content: structuredData && Object.keys(structuredData).length > 0 ? JSON.stringify(structuredData) : content },
          ];
        }

        // Build content object with structured data
        const contentObj: Record<string, unknown> = {
          generated: true,
          model: 'google/gemini-3-flash-preview',
          conversation_history: savedHistory,
        };
        if (structuredData && Object.keys(structuredData).length > 0) {
          contentObj.structured = structuredData;
        }
        if (validationErrors && validationErrors.length > 0) {
          contentObj.validation_errors = validationErrors;
        }

        await supabase.from('campaign_assets')
          .update({
            status: 'completed',
            text_content: content,
            content: contentObj,
          })
          .eq('campaign_id', campaignId)
          .eq('asset_type', assetType)
          .eq('version_number', versionNumber);

        const { data: asset } = await supabase.from('campaign_assets')
          .select('id')
          .eq('campaign_id', campaignId)
          .eq('asset_type', assetType)
          .eq('version_number', versionNumber)
          .single();

        if (asset) {
          await supabase.from('campaign_asset_versions').insert([{
            campaign_id: campaignId,
            campaign_asset_id: asset.id,
            version_number: versionNumber,
            content: { generated: true },
            text_content: content,
            created_by: job.user_id,
          }]);
        }

        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'asset_completed', message: `${assetType} generated successfully${validationErrors ? ' (with validation warnings)' : ''}`,
        });
      } catch (assetErr) {
        const assetErrorMessage = getErrorMessage(assetErr);
        await supabase.from('campaign_assets')
          .update({ status: 'failed', content: { error: assetErrorMessage } })
          .eq('campaign_id', campaignId)
          .eq('asset_type', assetType)
          .eq('version_number', versionNumber);

        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'asset_failed', message: `${assetType} failed: ${assetErrorMessage}`,
          level: 'error',
        });

        throw assetErr;
      }

      const remainingCount = assetTypes.filter(at => at !== assetType).length;
      if (remainingCount > 0) {
        const { data: pendingAssets } = await supabase.from('campaign_assets')
          .select('status, asset_type')
          .eq('campaign_id', campaignId)
          .eq('version_number', versionNumber)
          .in('status', ['queued', 'generating']);

        if (pendingAssets && pendingAssets.length > 0) {
          return jsonResponse({ success: true, partial: true, completed: assetType, remaining: pendingAssets.length }, 202);
        }
      }
    }

    const { data: allAssets } = await supabase.from('campaign_assets')
      .select('status')
      .eq('campaign_id', campaignId)
      .eq('version_number', versionNumber);

    const allCompleted = allAssets?.every((a) => a.status === 'completed');
    if (allCompleted) {
      const isFullGeneration = job.job_type === 'campaign_generate_full' || job.job_type === 'campaign_regenerate_full';
      const shouldRegenerateImagesForAsset =
        job.job_type === 'campaign_regenerate_asset' &&
        assetTypes.length === 1 &&
        IMAGE_ASSET_TYPES.has(assetTypes[0]);

      if (isFullGeneration) {
        await supabase.from('campaigns').update({ status: 'generating' }).eq('id', campaignId);

        const imageJobKey = `campaign_generate_images:${campaignId}:v${versionNumber}`;
        const zipJobKey = `campaign_build_zip:${campaignId}:v${versionNumber}`;

        const [{ data: existingImageJobs }, { data: existingZipJobs }] = await Promise.all([
          supabase.from('automation_jobs')
            .select('id')
            .eq('idempotency_key', imageJobKey)
            .in('status', ['queued', 'running', 'succeeded']),
          supabase.from('automation_jobs')
            .select('id')
            .eq('idempotency_key', zipJobKey)
            .in('status', ['queued', 'running', 'succeeded']),
        ]);

        const downstreamJobs = [];

        if (!existingImageJobs || existingImageJobs.length === 0) {
          downstreamJobs.push({
            user_id: job.user_id,
            campaign_id: campaignId,
            job_type: 'campaign_generate_images',
            idempotency_key: imageJobKey,
            status: 'queued',
            payload: { campaign_id: campaignId, version_number: versionNumber },
          });
        }

        if (!existingZipJobs || existingZipJobs.length === 0) {
          downstreamJobs.push({
            user_id: job.user_id,
            campaign_id: campaignId,
            job_type: 'campaign_build_zip',
            idempotency_key: zipJobKey,
            status: 'queued',
            payload: { campaign_id: campaignId, version_number: versionNumber },
          });
        }

        if (downstreamJobs.length > 0) {
          await supabase.from('automation_jobs').insert(downstreamJobs);
        }
      } else if (shouldRegenerateImagesForAsset && targetAssetId) {
        await supabase.from('campaigns').update({ status: 'generating' }).eq('id', campaignId);

        const imageJobKey = `campaign_generate_images:${campaignId}:${targetAssetId}:v${versionNumber}`;
        const { data: existingImageJobs } = await supabase.from('automation_jobs')
          .select('id')
          .eq('idempotency_key', imageJobKey)
          .in('status', ['queued', 'running', 'succeeded']);

        if (!existingImageJobs || existingImageJobs.length === 0) {
          await supabase.from('automation_jobs').insert({
            user_id: job.user_id,
            campaign_id: campaignId,
            job_type: 'campaign_generate_images',
            idempotency_key: imageJobKey,
            status: 'queued',
            payload: {
              campaign_id: campaignId,
              asset_id: targetAssetId,
              asset_type: assetTypes[0],
              version_number: versionNumber,
              force_regenerate: true,
              user_instructions: userInstructions,
            },
          });
        }
      } else {
        await reconcileCampaignStatus(supabase, campaignId);
      }

      await logActivity(supabase, {
        actorUserId: job.user_id, entityType: 'campaign', entityId: campaignId,
        action: isFullGeneration ? 'generation_completed' : 'asset_regenerated', campaignId,
      });

      const { data: profile } = await supabase.from('profiles').select('email, full_name').eq('id', job.user_id).single();
      const { data: campaignData } = await supabase.from('campaigns').select('name').eq('id', campaignId).single();
      if (profile) {
        await enqueueNotification(supabase, {
          userId: job.user_id,
          recipientEmail: profile.email,
          notificationType: isFullGeneration ? 'generation_completed' : 'asset_regenerated',
          campaignId,
          campaignName: campaignData?.name,
          userName: profile.full_name ?? undefined,
        });
      }

      await writeLog(supabase, {
        userId: job.user_id, campaignId, jobId: job_id,
        eventType: 'campaign_completed',
        message: isFullGeneration
          ? 'Text assets generated. Image generation and ZIP build are still processing.'
          : `Asset regeneration completed for ${assetTypes.join(', ')}.`,
      });
    }

    return jsonResponse({ success: true, assets_generated: assetTypes.length });
  } catch (err) {
    console.error(err);
    return errorResponse(getErrorMessage(err) || 'Internal error', 500);
  }
});

function buildAssetPrompt(assetType: string, context: string, schemaTemplate: string): string {
  const instructions: Record<string, string> = {
    campaign_brief: `Create a comprehensive campaign brief including objectives, target audience summary, key messaging pillars, tone guidelines, channel strategy, and success metrics.`,
    ad_copy: `Write 5 variations of ad copy for each channel listed. Each variation should have a unique angle, headline, body text, and call-to-action optimized for the specific channel.`,
    social_captions: `Write 10 social media captions optimized for engagement. Include relevant hashtags and emoji. Vary the tone, angle, and platform fit.`,
    email_copy: `Write a complete email marketing sequence (3 emails): welcome/intro, value/benefit, and conversion/CTA. Include subject lines, preview text, body copy, and CTA text.`,
    landing_page_copy: `Write complete landing page copy including: hero section with headline, subheadline, CTAs, and supporting paragraph; 3 benefit sections with bullets; credibility section; 5 FAQ items; and final CTA section. Also include full_page_markdown with the complete page rendered in markdown.`,
    blog_post: `Write a complete, SEO-optimized blog post (1500-2000 words). Include title, meta description, introduction hook, 4-6 sections with headings, body_markdown with the full article, CTA text, and 5 link anchor texts.`,
    image_prompts: `Create 10 detailed image generation prompts for marketing visuals. Include hero images, social media graphics, paid ad creatives, email headers, and landing page visuals. Be specific about composition, style, colors, and mood.`,
    banner_graphics: `Create specifications and copy for 5 banner ad sizes (728x90, 300x250, 160x600, 320x50, 970x250). Include headline, body text, CTA text, visual direction, and primary angle for each.`,
    video_script: `Write a 60-second video script including title, opening hook, scenes with visual direction, voiceover, on-screen text, sound direction, CTA, and music direction. Also include full_script_text with the complete script.`,
    offer_variations: `Create 5 different offer framings/angles. Each should have a unique name, core angle, hook, value proposition, target pain point, buyer trigger, objection addressed, urgency mechanism, bonus structure, audience appeal explanation, and CTA direction.`,
    cta_variations: `Create call-to-action variations organized into 5 intent groups (learn_more, buy_now, sign_up, book_a_call, download). Each group should have 4 variations with button text, surrounding context copy, primary angle, and funnel stage fit.`,
    metadata: `Generate SEO and campaign metadata including: meta title, meta description, OG tags, UTM parameters for each channel, tracking event names, and A/B test hypotheses.`,
  };

  const instruction = instructions[assetType] ?? `Generate marketing content for: ${assetType}`;

  return `${instruction}

CAMPAIGN CONTEXT:
${context}

You MUST return your response as valid JSON matching this exact schema:
${schemaTemplate}

Fill in ALL empty string fields with high-quality, relevant content based on the campaign context above. Do not add or remove any keys. Do not wrap the JSON in code fences or include any text outside the JSON object.`;
}
