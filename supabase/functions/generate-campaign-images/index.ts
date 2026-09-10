import { serve } from 'https://deno.land/std@0.168.0/http/server.ts';
import {
  corsHeaders, jsonResponse, errorResponse,
  createServiceClient, writeLog, reconcileCampaignStatus,
  fetchPrompts, interpolatePrompt, buildPromptVars, sanitizeUpstreamError, loadBrandKit,
} from '../_shared/utils.ts';
import { assertInternalAuth } from '../_shared/internalAuth.ts';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Asset types that should get images generated
const IMAGE_ASSET_TYPES = ['ad_copy', 'social_captions', 'email_copy', 'banner_graphics', 'image_prompts', 'landing_page_copy', 'blog_post'];

const DEADLINE_MS = 50_000; // Return before 60s edge function timeout

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  const denied = assertInternalAuth(req);
  if (denied) return denied;

  try {
    const startTime = Date.now();
    const { job_id, job } = await req.json();
    if (!job) return errorResponse('job required');

    const supabase = createServiceClient();
    const payload = job.payload;
    const campaignId = payload.campaign_id ?? job.campaign_id;
    const assetId = payload.asset_id;
    const variationIndex = payload.variation_index ?? 0;
    const customPrompt = payload.custom_prompt;
    const userInstructions = payload.user_instructions ?? null;

    const isRegeneration = job.job_type === 'campaign_regenerate_image';
    const forceRegenerateAllImages = payload.force_regenerate === true;
    const shouldOverwriteExistingImages = isRegeneration || forceRegenerateAllImages;
    const shouldProcessVariation = (index: number) => !isRegeneration || index === variationIndex;

    const leonardoApiKey = Deno.env.get('LEONARDO_API_KEY');
    if (!leonardoApiKey) throw new Error('LEONARDO_API_KEY not configured');

    // Load admin-configured LeonardoAI style ID (Dynamic preset by default)
    const { data: styleSetting } = await supabase
      .from('app_settings')
      .select('value')
      .eq('key', 'leonardo_style_id')
      .single();
    const styleId: string =
      (typeof styleSetting?.value === 'string'
        ? styleSetting.value
        : (styleSetting?.value as any)?.value) ?? '111dc692-d470-4eec-b791-3475abac4c46';

    // Load campaign context for branding
    const { data: campaign } = await supabase
      .from('campaigns')
      .select('*, avatars(*), products(*)')
      .eq('id', campaignId)
      .single();
    if (!campaign) throw new Error('Campaign not found');

    await supabase.from('campaigns').update({ status: 'generating' }).eq('id', campaignId);

    const product = campaign.products as any;
    const avatar = campaign.avatars as any;
    const channels = (campaign.channel_mix as string[]) ?? [];

    // Fetch admin-managed prompts and build vars
    const promptsMap = await fetchPrompts(supabase);
    const brandKit = await loadBrandKit(supabase, (campaign as any).brand_kit_id);
    const vars = buildPromptVars(campaign, avatar, product, channels, brandKit);


    // Determine what to generate images for
    let assetIds: string[] = [];

    if (assetId) {
      // Single asset image generation/regeneration
      assetIds = [assetId];
    } else {
      // Batch: get all completed assets that need images
      const { data: assets } = await supabase
        .from('campaign_assets')
        .select('id, asset_type')
        .eq('campaign_id', campaignId)
        .eq('status', 'completed')
        .in('asset_type', IMAGE_ASSET_TYPES);

      assetIds = (assets ?? []).map((a: any) => a.id);
    }

    let imagesGenerated = 0;
    let hitDeadline = false;
    const isNearDeadline = () => (Date.now() - startTime) > DEADLINE_MS;

    // Helper: resolve image prompt from DB or fallback
    // For image generation, always use short descriptive prompts
    // DB prompts are designed for text models to write prompts - NOT for direct image generation
    function resolveImagePrompt(assetType: string, textContent: string, vIndex: number): string {
      return buildImagePrompt(assetType, textContent, product, avatar, campaign, vIndex, brandKit);
    }


    // Helper: generate a single image for an asset+variation
    async function generateSingleImage(
      currentAssetId: string,
      assetType: string,
      imagePrompt: string,
      vIndex: number,
    ) {
      // Check for existing record (unique constraint ensures at most one per asset+variation)
      const { data: existingImage } = await supabase
        .from('campaign_asset_images')
        .select('id, status, file_path, public_url')
        .eq('campaign_asset_id', currentAssetId)
        .eq('variation_index', vIndex)
        .maybeSingle();

      // Skip if already completed with valid image — unless this is a regeneration request
      if (!shouldOverwriteExistingImages && existingImage?.status === 'completed' && existingImage.file_path) {
        imagesGenerated++;
        return;
      }

      // Upsert the record: create if missing, update if exists
      let imageRecordId: string;
      if (existingImage) {
        imageRecordId = existingImage.id;
        await supabase.from('campaign_asset_images').update({
          status: 'generating',
          prompt: imagePrompt,
          error_message: null,
        }).eq('id', imageRecordId);
      } else {
        const { data: inserted } = await supabase.from('campaign_asset_images').upsert([{
          campaign_asset_id: currentAssetId,
          campaign_id: campaignId,
          variation_index: vIndex,
          prompt: imagePrompt,
          status: 'generating',
        }], { onConflict: 'campaign_asset_id,variation_index' }).select('id').single();
        imageRecordId = inserted?.id ?? '';
      }

      if (!imageRecordId) {
        console.error(`Failed to get image record ID for ${currentAssetId} v${vIndex}`);
        return;
      }

      try {
        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'image_generating',
          message: `Generating image for ${assetType} variation ${vIndex}`,
        });

        // Keep the prompt short and direct, but always preserve any custom user instruction.
        const normalizedPrompt = imagePrompt.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim();
        const normalizedInstructions = userInstructions?.replace(/\n+/g, ' ').replace(/\s+/g, ' ').trim() ?? '';
        const instructionSuffix = normalizedInstructions
          ? ` PRIORITY user instruction: ${normalizedInstructions}`
          : '';
        const maxPromptLength = 380;
        const basePromptBudget = Math.max(120, maxPromptLength - instructionSuffix.length);
        const basePrompt = normalizedPrompt.slice(0, basePromptBudget).trim();
        const cleanPrompt = `${basePrompt}${instructionSuffix}`.trim().slice(0, maxPromptLength);
        const generationPrompt = `Generate a NEW image for variation ${vIndex + 1}: ${cleanPrompt}`;

        // Submit generation to LeonardoAI (Nano Banana Pro / gemini-image-2)
        const createResponse = await fetch('https://cloud.leonardo.ai/api/rest/v2/generations', {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${leonardoApiKey}`,
            'Content-Type': 'application/json',
            'Accept': 'application/json',
          },
          body: JSON.stringify({
            model: 'gemini-2.5-flash-image',
            parameters: {
              width: 1024,
              height: 1024,
              prompt: generationPrompt,
              quantity: 1,
              style_ids: [styleId],
              prompt_enhance: 'OFF',
            },
            public: false,
          }),
        });

        if (!createResponse.ok) {
          const errText = await createResponse.text();
          throw new Error(`LeonardoAI request failed: ${createResponse.status} — ${errText}`);
        }

        const createData = await createResponse.json();
        const generationId: string =
          createData.generate?.generationId ??
          createData.sdGenerationJob?.generationId ??
          createData.generationId ??
          createData.id;
        if (!generationId) throw new Error('LeonardoAI did not return a generationId');

        // Poll for completion (max 60 seconds, every 3 seconds)
        let imageUrl: string | null = null;
        for (let attempt = 0; attempt < 20; attempt++) {
          await new Promise((resolve) => setTimeout(resolve, 3000));

          const pollResponse = await fetch(
            `https://cloud.leonardo.ai/api/rest/v1/generations/${generationId}`,
            {
              headers: {
                'Authorization': `Bearer ${leonardoApiKey}`,
                'Accept': 'application/json',
              },
            },
          );

          if (!pollResponse.ok) continue;

          const pollData = await pollResponse.json();
          const gen = pollData.generations_by_pk;
          const status: string = gen?.status ?? '';

          if (status === 'COMPLETE') {
            const images: Array<{ url: string }> = gen?.generated_images ?? [];
            if (images.length > 0) {
              imageUrl = images[0].url;
              break;
            }
          }
          if (status === 'FAILED') {
            throw new Error('LeonardoAI generation failed');
          }
        }

        if (!imageUrl) throw new Error('LeonardoAI generation timed out after 60 seconds');

        // Download generated image bytes from LeonardoAI CDN
        const imgRes = await fetch(imageUrl);
        if (!imgRes.ok) throw new Error(`Failed to download generated image: ${imgRes.status}`);
        const contentType = imgRes.headers.get('content-type') ?? 'image/png';
        const imageFormat = contentType.includes('jpeg') || contentType.includes('jpg')
          ? 'jpg'
          : contentType.includes('webp')
            ? 'webp'
            : 'png';
        const imageBytes = new Uint8Array(await imgRes.arrayBuffer());

        // Private bucket: path MUST start with the campaign owner's user_id to satisfy storage RLS
        // when generating signed URLs from the client. Format:
        // {user_id}/campaigns/{campaign_id}/assets/{asset_id}/img_v{vIndex}_{ts}.{ext}
        const ownerId = (campaign as any)?.user_id ?? job.user_id;
        const filePath = `${ownerId}/campaigns/${campaignId}/assets/${currentAssetId}/img_v${vIndex}_${Date.now()}.${imageFormat}`;

        const { error: uploadErr } = await supabase.storage
          .from('campaign-assets')
          .upload(filePath, imageBytes, {
            contentType: `image/${imageFormat}`,
            upsert: true,
          });

        if (uploadErr) throw new Error(`Upload failed: ${uploadErr.message}`);

        // Do NOT store getPublicUrl() — bucket is private. Frontend creates signed URLs on demand from file_path.
        await supabase.from('campaign_asset_images').update({
          status: 'completed',
          file_path: filePath,
          public_url: null,
          error_message: null,
        }).eq('id', imageRecordId);

        if (vIndex === 0) {
          await supabase.from('campaign_assets').update({
            preview_url: null,
          }).eq('id', currentAssetId);
        }

        imagesGenerated++;

        // Delay between successive image generations to avoid rate limits
        await new Promise(r => setTimeout(r, 2000));

        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'image_completed',
          message: `Image generated for ${assetType} variation ${vIndex}`,
        });

      } catch (imgErr) {
        const imgErrorMessage = getErrorMessage(imgErr);
        await supabase.from('campaign_asset_images').update({
          status: 'failed',
          error_message: imgErrorMessage,
        }).eq('id', imageRecordId);

        await writeLog(supabase, {
          userId: job.user_id, campaignId, jobId: job_id,
          eventType: 'image_failed',
          message: `Image generation failed for ${assetType}: ${imgErrorMessage}`,
          level: 'error',
        });

        console.error(`Image gen failed for ${currentAssetId} v${vIndex}:`, imgErr);
      }
    }

    for (const currentAssetId of assetIds) {
      if (hitDeadline) break;

      const { data: asset } = await supabase
        .from('campaign_assets')
        .select('*')
        .eq('id', currentAssetId)
        .single();

      if (!asset || !asset.text_content) continue;

      // Try to get structured JSON data from content.structured
      const structured = (asset.content as any)?.structured as Record<string, unknown> | undefined;

      if (asset.asset_type === 'image_prompts') {
        // Prefer structured JSON prompts
        if (structured?.image_prompts && Array.isArray(structured.image_prompts)) {
          const items = structured.image_prompts as any[];
          for (let i = 0; i < items.length; i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            const p = items[i];
            // Use short descriptive text, not the full instructional prompt
            const promptText = (p.prompt_text || '').replace(/\n+/g, ' ').trim().slice(0, 200);
            if (!promptText || promptText.length < 10) continue;
            if (!shouldProcessVariation(i)) continue;
            await generateSingleImage(currentAssetId, asset.asset_type, promptText, i);
          }
        } else {
          // Fallback: parse from markdown text
          const prompts = parseImagePrompts(asset.text_content);
          for (let i = 0; i < prompts.length; i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            if (!shouldProcessVariation(i)) continue;
            await generateSingleImage(currentAssetId, asset.asset_type, prompts[i].slice(0, 200), i);
          }
        }
      } else if (asset.asset_type === 'landing_page_copy') {
        // Prefer structured: count benefit_sections + hero + credibility + faq + final_cta
        if (structured?.benefit_sections && Array.isArray(structured.benefit_sections)) {
          const sections = structured.benefit_sections as any[];
          // Generate images for hero + each benefit section + credibility + final CTA
          const sectionCount = 1 + sections.length + 1 + 1; // hero, benefits, credibility, final cta
          for (let i = 0; i < Math.min(10, sectionCount); i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            if (!shouldProcessVariation(i)) continue;
            let imagePrompt = customPrompt || resolveImagePrompt(asset.asset_type, asset.text_content, i);
            if (userInstructions) {
              imagePrompt += `\n\nIMPORTANT additional instructions from the user: ${userInstructions}`;
            }
            await generateSingleImage(currentAssetId, asset.asset_type, imagePrompt, i);
          }
        } else {
          const sectionCount = Math.min(10, Math.max(5, countSections(asset.text_content)));
          for (let i = 0; i < sectionCount; i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            if (!shouldProcessVariation(i)) continue;
            let imagePrompt = customPrompt || resolveImagePrompt(asset.asset_type, asset.text_content, i);
            if (userInstructions) {
              imagePrompt += `\n\nIMPORTANT additional instructions from the user: ${userInstructions}`;
            }
            await generateSingleImage(currentAssetId, asset.asset_type, imagePrompt, i);
          }
        }
      } else if (asset.asset_type === 'banner_graphics') {
        // Prefer structured banner_items
        if (structured?.banner_items && Array.isArray(structured.banner_items)) {
          const items = structured.banner_items as any[];
          for (let i = 0; i < items.length; i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            if (!shouldProcessVariation(i)) continue;
            const b = items[i];
            let imagePrompt = customPrompt || `Professional digital banner ad for ${product?.name || 'brand'}, size ${b.size}. Visual: ${b.visual_direction || 'clean modern design'}. Headline: "${b.headline}". High-impact, eye-catching, professional typography.`;
            if (userInstructions) {
              imagePrompt += ` ${userInstructions}`;
            }
            await generateSingleImage(currentAssetId, asset.asset_type, imagePrompt, i);
          }
        } else {
          const bannerSections = parseBannerSections(asset.text_content);
          for (let i = 0; i < bannerSections.length; i++) {
            if (isNearDeadline()) { hitDeadline = true; break; }
            if (!shouldProcessVariation(i)) continue;
            let imagePrompt = customPrompt || buildBannerImagePrompt(bannerSections[i], product, avatar, campaign, i);
            if (userInstructions) {
              imagePrompt += `\n\nIMPORTANT additional instructions from the user: ${userInstructions}`;
            }
            await generateSingleImage(currentAssetId, asset.asset_type, imagePrompt, i);
          }
        }
      } else {
        let imagePrompt = customPrompt || resolveImagePrompt(asset.asset_type, asset.text_content, variationIndex);
        if (userInstructions) {
          imagePrompt += `\n\nIMPORTANT additional instructions from the user: ${userInstructions}`;
        }
        await generateSingleImage(currentAssetId, asset.asset_type, imagePrompt, variationIndex);
      }
    }

    // If we hit the deadline, return partial success so the worker retries for remaining images
    if (hitDeadline) {
      await reconcileCampaignStatus(supabase, campaignId);
      await writeLog(supabase, {
        userId: job.user_id, campaignId, jobId: job_id,
        eventType: 'image_batch_partial',
        message: `Generated ${imagesGenerated} images before deadline, will continue on retry`,
        level: 'warn',
      });
      return errorResponse(`Partial: generated ${imagesGenerated} images, need retry for remaining`, 202);
    }

    await reconcileCampaignStatus(supabase, campaignId);
    return jsonResponse({ success: true, images_generated: imagesGenerated });
  } catch (err) {
    const errorMessage = getErrorMessage(err);
    console.error(err);
    return errorResponse(errorMessage || 'Internal error', 500);
  }
});

function buildImagePrompt(
  assetType: string,
  textContent: string,
  product: any,
  avatar: any,
  campaign: any,
  variationIndex: number,
  brandKit?: any,
): string {
  const brand = product?.name || 'a premium brand';
  const category = product?.category || 'lifestyle';

  // Extract a short, relevant snippet (just keywords/themes)
  const lines = textContent.split('\n').filter(l => l.trim() && !l.startsWith('#') && !l.startsWith('*'));
  const snippet = lines.slice(0, 3).join(' ').slice(0, 150);

  const angles = [
    'modern and minimalist',
    'warm and inviting',
    'bold and dynamic',
    'elegant and sophisticated',
    'clean and professional',
    'vibrant and energetic',
    'serene and calming',
    'luxurious and premium',
  ];
  const angle = angles[variationIndex % angles.length];

  const prompts: Record<string, string> = {
    ad_copy: `Professional ${angle} digital advertisement photo for ${brand} ${category}. High-quality product showcase, clean typography, ${angle} style, suitable for social media advertising. Studio quality.`,
    social_captions: `Eye-catching ${angle} social media post image for ${brand} ${category}. Square format, visually engaging, modern aesthetic, scroll-stopping composition. Professional photography style.`,
    email_copy: `Professional ${angle} email header banner for ${brand} ${category}. Wide format, clean design, brand-appropriate colors, polished marketing visual.`,
    banner_graphics: `Professional ${angle} web banner advertisement for ${brand} ${category}. Clean layout, bold visual, high-impact design, suitable for display advertising.`,
    landing_page_copy: `${angle} landing page hero image for ${brand} ${category}. Modern web design, professional photography, visually communicates value, conversion-focused. Section ${variationIndex + 1}.`,
    blog_post: `Professional editorial-quality featured image for a ${category} blog article about ${brand}. Wide format 16:9, ${angle} style, authoritative and trustworthy. Professional photography.`,
    image_prompts: snippet || `Professional marketing visual for ${brand} ${category}. ${angle} style, high quality.`,
  };

  let prompt = prompts[assetType] || `Professional ${angle} marketing image for ${brand} ${category}. High quality, polished.`;

  // Append concise brand style suffix when a brand kit is attached
  if (brandKit) {
    const colors = Array.isArray(brandKit.colors) ? (brandKit.colors as string[]).slice(0, 5) : [];
    const brandName = brandKit.name ? String(brandKit.name) : brand;
    const suffixParts: string[] = [];
    if (colors.length > 0) suffixParts.push(`use a palette of ${colors.join(', ')}`);
    suffixParts.push(`clean, on-brand, consistent with ${brandName} aesthetic`);
    const suffix = ` Brand style: ${suffixParts.join('; ')}.`;
    // Trim to keep prompts bounded (~600 chars max)
    const combined = `${prompt}${suffix}`;
    prompt = combined.length > 600 ? combined.slice(0, 600) : combined;
  }

  return prompt;
}


/** Parse individual image prompts from the image_prompts asset text content */
function parseImagePrompts(textContent: string): string[] {
  const prompts: string[] = [];
  const lines = textContent.split('\n');
  let currentPrompt: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    // Skip empty lines, headers, separators
    if (!trimmed || /^#{1,6}\s/.test(trimmed) || /^(\*{3,}|-{3,}|_{3,})$/.test(trimmed)) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(' ').trim());
        currentPrompt = [];
      }
      continue;
    }
    // Numbered prompt start: "1. Hero Image: ..."
    const numbered = trimmed.match(/^\d+\.\s*(.*)/);
    if (numbered) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(' ').trim());
      }
      // Strip markdown formatting
      currentPrompt = [numbered[1].replace(/\*\*/g, '').replace(/\*/g, '').trim()];
      continue;
    }
    // Bold label like "**Hero Image (Landing Page):**"
    if (/^\*\*/.test(trimmed)) {
      if (currentPrompt.length > 0) {
        prompts.push(currentPrompt.join(' ').trim());
      }
      currentPrompt = [trimmed.replace(/\*\*/g, '').trim()];
      continue;
    }
    // Continuation line
    currentPrompt.push(trimmed.replace(/\*\*/g, '').replace(/\*/g, '').trim());
  }
  if (currentPrompt.length > 0) {
    prompts.push(currentPrompt.join(' ').trim());
  }

  return prompts.filter(p => p.length > 20); // Filter out too-short fragments
}

/** Count distinct sections in landing page copy to determine how many images to generate */
function countSections(textContent: string): number {
  const lines = textContent.split('\n');
  let sections = 0;
  for (const line of lines) {
    const trimmed = line.trim();
    // Count markdown headers or bold section titles
    if (/^#{1,3}\s/.test(trimmed) || /^\*\*[^*]+\*\*/.test(trimmed)) {
      sections++;
    }
  }
  // Default to 7 if we can't detect sections
  return sections > 0 ? sections : 7;
}

/** Parse banner graphics text into individual banner sections */
function parseBannerSections(textContent: string): { title: string; details: string }[] {
  const sections: { title: string; details: string }[] = [];
  const chunks = textContent.split(/(?=^###\s)/m).filter(s => s.trim());

  for (const chunk of chunks) {
    const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
    if (lines.length === 0) continue;
    const titleMatch = lines[0].match(/^###\s+(.+)/);
    const title = titleMatch ? titleMatch[1].replace(/\*\*/g, '') : lines[0].replace(/\*\*/g, '');
    const detailLines = lines.slice(1).filter(l => !/^(\*{3,}|-{3,}|_{3,})$/.test(l));
    sections.push({ title: title.trim(), details: detailLines.join('\n') });
  }

  // Fallback: split by --- separators
  if (sections.length <= 1) {
    const fallbackChunks = textContent.split(/\n-{3,}\n/).filter(s => s.trim());
    if (fallbackChunks.length > 1) {
      sections.length = 0;
      for (const chunk of fallbackChunks) {
        const lines = chunk.split('\n').map(l => l.trim()).filter(Boolean);
        if (lines.length === 0) continue;
        sections.push({ title: lines[0].replace(/[#*]/g, '').trim(), details: lines.slice(1).join('\n') });
      }
    }
  }

  return sections;
}

/** Build a specific image prompt for a single banner variation */
function buildBannerImagePrompt(
  banner: { title: string; details: string },
  product: any,
  _avatar: any,
  _campaign: any,
  _index: number,
): string {
  const brand = product?.name || 'Brand';
  const dimMatch = banner.title.match(/\((\d+)x(\d+)\)/);
  const dimensions = dimMatch ? ` ${dimMatch[1]}x${dimMatch[2]}` : '';
  // Extract headline from details if present
  const headlineMatch = banner.details.match(/Headline[:\s]*["']?([^"'\n]+)/i);
  const headline = headlineMatch ? headlineMatch[1].trim().slice(0, 60) : '';
  const headlinePart = headline ? ` Text: "${headline}".` : '';
  return `Professional${dimensions} web banner ad for ${brand}.${headlinePart} Clean modern design, bold typography, eye-catching.`;
}
