import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, createServiceClient, createUserClient } from "../_shared/utils.ts";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function requestImageBytes(
  leonardoApiKey: string,
  styleId: string,
  imagePrompt: string,
): Promise<{ bytes: Uint8Array; format: string } | undefined> {
  // Submit generation to LeonardoAI (Nano Banana Pro / gemini-image-2)
  const createResponse = await fetch("https://cloud.leonardo.ai/api/rest/v2/generations", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${leonardoApiKey}`,
      "Content-Type": "application/json",
      "Accept": "application/json",
    },
    body: JSON.stringify({
      model: "gemini-2.5-flash-image",
      parameters: {
        width: 1024,
        height: 1024,
        prompt: imagePrompt,
        quantity: 1,
        style_ids: [styleId],
        prompt_enhance: "OFF",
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
  if (!generationId) throw new Error("LeonardoAI did not return a generationId");

  // Poll for completion (max 60 seconds, every 3 seconds)
  let imageUrl: string | null = null;
  for (let attempt = 0; attempt < 20; attempt++) {
    await sleep(3000);

    const pollResponse = await fetch(
      `https://cloud.leonardo.ai/api/rest/v1/generations/${generationId}`,
      {
        headers: {
          "Authorization": `Bearer ${leonardoApiKey}`,
          "Accept": "application/json",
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

  if (!imageUrl) throw new Error("LeonardoAI generation timed out after 60 seconds");

  const imgRes = await fetch(imageUrl);
  if (!imgRes.ok) throw new Error(`Failed to download generated image: ${imgRes.status}`);
  const contentType = imgRes.headers.get("content-type") ?? "image/png";
  const format = contentType.includes("jpeg") || contentType.includes("jpg")
    ? "jpg"
    : contentType.includes("webp")
      ? "webp"
      : "png";
  const bytes = new Uint8Array(await imgRes.arrayBuffer());
  return { bytes, format };
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Unauthorized' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const token = authHeader.replace(/^Bearer\s+/i, '').trim();
    const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';
    const internalSecret = Deno.env.get('INTERNAL_FUNCTION_SECRET') ?? '';
    const isInternalCall = !!token && (token === serviceKey || (internalSecret && token === internalSecret));

    const { custom_asset_id, only_index, job_id } = await req.json();
    if (!custom_asset_id) {
      return new Response(JSON.stringify({ error: "custom_asset_id required" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const svc = createServiceClient();
    const { data: row, error } = await svc
      .from("custom_assets")
      .select("id, user_id, campaign_id, structured_content")
      .eq("id", custom_asset_id)
      .single();
    if (error || !row) throw error ?? new Error("Custom asset not found");

    if (isInternalCall) {
      // Verify ownership via the job payload, not the request body.
      if (!job_id) {
        return new Response(JSON.stringify({ error: 'Internal call requires job_id' }), {
          status: 400, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      const { data: job } = await svc
        .from('automation_jobs')
        .select('id, user_id, payload, job_type')
        .eq('id', job_id)
        .single();
      const payloadAssetId = (job?.payload as Record<string, unknown> | null | undefined)?.custom_asset_id;
      if (!job || job.job_type !== 'custom_asset_image' || job.user_id !== row.user_id || payloadAssetId !== custom_asset_id) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    } else {
      // User-triggered: verify JWT and ownership.
      const userClient = createUserClient(authHeader);
      const { data: { user }, error: authErr } = await userClient.auth.getUser();
      if (authErr || !user) {
        return new Response(JSON.stringify({ error: 'Unauthorized' }), {
          status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
      if (row.user_id !== user.id) {
        return new Response(JSON.stringify({ error: 'Forbidden' }), {
          status: 403, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
        });
      }
    }

    const content = (row.structured_content ?? {}) as any;
    const items: any[] = Array.isArray(content?.items) ? [...content.items] : [];

    // Mark the row as generating
    await svc.from("custom_assets")
      .update({ images_status: "generating" })
      .eq("id", custom_asset_id);

    if (job_id) {
      await svc.from("automation_jobs")
        .update({ status: "running" })
        .eq("id", job_id);
      await svc.from("generation_logs").insert({
        user_id: row.user_id,
        campaign_id: row.campaign_id,
        automation_job_id: job_id,
        level: "info",
        event_type: "custom_image_start",
        message: `Starting image generation for custom asset`,
        metadata: { custom_asset_id },
      });
    }

    const leonardoApiKey = Deno.env.get("LEONARDO_API_KEY");
    if (!leonardoApiKey) throw new Error("LEONARDO_API_KEY not configured");

    // Load admin-configured LeonardoAI style ID (Dynamic preset by default)
    const { data: styleSetting } = await svc
      .from("app_settings")
      .select("value")
      .eq("key", "leonardo_style_id")
      .single();
    const styleId: string =
      (typeof styleSetting?.value === "string"
        ? styleSetting.value
        : (styleSetting?.value as any)?.value) ?? "111dc692-d470-4eec-b791-3475abac4c46";

    let successCount = 0;
    let failureCount = 0;
    let processedCount = 0;

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (!item || !item.image || typeof item.image !== "object") continue;
      const prompt: string | undefined = item.image.prompt;
      if (!prompt || !prompt.trim()) continue;
      if (typeof only_index === "number" && item.index !== only_index) continue;

      // Idempotency: skip already-ready items unless explicitly targeted by only_index
      if (
        item.image.status === "ready" &&
        item.image.public_url &&
        typeof only_index !== "number"
      ) {
        successCount++;
        continue;
      }

      processedCount++;

      // Mark this item generating
      items[i] = { ...item, image: { ...item.image, status: "generating" } };
      await svc.from("custom_assets")
        .update({ structured_content: { ...content, items } })
        .eq("id", custom_asset_id);

      if (job_id) {
        await svc.from("generation_logs").insert({
          user_id: row.user_id,
          campaign_id: row.campaign_id,
          automation_job_id: job_id,
          level: "info",
          event_type: "custom_image_generating",
          message: `Generating image for item ${item.index}`,
          metadata: { custom_asset_id, item_index: item.index },
        });
      }

      try {
        const cleanPrompt = `${prompt}${
          item.image.style_notes ? ` Style: ${item.image.style_notes}` : ""
        }${
          item.image.aspect_ratio ? ` Aspect ratio: ${item.image.aspect_ratio}` : ""
        }`.replace(/\s+/g, " ").trim().slice(0, 300);
        const fallbackPrompt = `Generate an image: Premium campaign visual for ${
          item.item_title ?? "this asset"
        }. ${item.image.style_notes ?? "Clean, professional, brand-safe composition."} No text, logos, weapons, or unsafe content.`
          .replace(/\s+/g, " ")
          .trim()
          .slice(0, 300);
        let result: { bytes: Uint8Array; format: string } | undefined;
        try {
          result = await requestImageBytes(leonardoApiKey, styleId, `Generate an image: ${cleanPrompt}`);
        } catch (primaryError) {
          result = await requestImageBytes(leonardoApiKey, styleId, fallbackPrompt);
          if (!result) throw primaryError;
        }
        if (!result) {
          result = await requestImageBytes(leonardoApiKey, styleId, fallbackPrompt);
        }
        if (!result) {
          throw new Error("LeonardoAI returned no image data after retries");
        }
        const { bytes, format } = result;

        const filePath = `${row.user_id}/custom/${custom_asset_id}/item-${item.index}.${format}`;
        const { error: uploadErr } = await svc.storage
          .from("campaign-assets")
          .upload(filePath, bytes, { contentType: `image/${format}`, upsert: true });
        if (uploadErr) throw uploadErr;

        const { data: pub } = svc.storage
          .from("campaign-assets")
          .getPublicUrl(filePath);

        items[i] = {
          ...items[i],
          image: {
            ...items[i].image,
            status: "ready",
            public_url: pub?.publicUrl ?? null,
            file_path: filePath,
          },
        };
        successCount++;
        if (job_id) {
          await svc.from("generation_logs").insert({
            user_id: row.user_id,
            campaign_id: row.campaign_id,
            automation_job_id: job_id,
            level: "info",
            event_type: "custom_image_complete",
            message: `Image ready for item ${item.index}`,
            metadata: { custom_asset_id, item_index: item.index },
          });
        }
        await sleep(2000);
      } catch (e) {
        items[i] = {
          ...items[i],
          image: { ...items[i].image, status: "failed" },
        };
        failureCount++;
        await svc.from("generation_logs").insert({
          user_id: row.user_id,
          campaign_id: row.campaign_id,
          automation_job_id: job_id ?? null,
          level: "warn",
          event_type: "custom_asset_image_failed",
          message: `Image generation failed for item ${item.index}`,
          metadata: {
            error: e instanceof Error ? e.message : String(e),
            custom_asset_id,
            item_index: item.index,
          },
        });
      }

      // Persist after each item so realtime subscribers see progress
      await svc.from("custom_assets")
        .update({ structured_content: { ...content, items } })
        .eq("id", custom_asset_id);
    }

    // Determine final status
    let finalStatus: string;
    if (typeof only_index === "number") {
      // Targeted regeneration: recompute aggregate from the full items list
      const imageItems = items.filter(
        (it) => it && it.image && typeof it.image.prompt === "string" && it.image.prompt.trim(),
      );
      const statuses = imageItems.map((it) => it.image?.status);
      if (statuses.length === 0) {
        finalStatus = "ready";
      } else if (statuses.every((s) => s === "ready")) {
        finalStatus = "ready";
      } else if (statuses.some((s) => s === "ready") && statuses.some((s) => s === "failed")) {
        finalStatus = "partial";
      } else if (statuses.every((s) => s === "failed")) {
        finalStatus = "failed";
      } else {
        finalStatus = "generating";
      }
    } else if (processedCount === 0) {
      finalStatus = "ready";
    } else if (failureCount === 0) {
      finalStatus = "ready";
    } else if (successCount === 0) {
      finalStatus = "failed";
    } else {
      finalStatus = "partial";
    }

    await svc.from("custom_assets")
      .update({ images_status: finalStatus })
      .eq("id", custom_asset_id);

    if (job_id) {
      const jobFinalStatus = failureCount > 0 && successCount === 0 ? "failed" : "succeeded";
      await svc.from("automation_jobs")
        .update({ status: jobFinalStatus })
        .eq("id", job_id);
      await svc.from("generation_logs").insert({
        user_id: row.user_id,
        campaign_id: row.campaign_id,
        automation_job_id: job_id,
        level: jobFinalStatus === "failed" ? "error" : "info",
        event_type: "custom_image_done",
        message: `Image generation complete — ${successCount} succeeded, ${failureCount} failed`,
        metadata: { custom_asset_id, final_status: finalStatus },
      });
    }

    return new Response(JSON.stringify({ ok: true, status: finalStatus, success: successCount, failure: failureCount }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-custom-asset-images error:", e);
    try {
      const body = await req.clone?.()?.json?.().catch?.(() => ({})) ?? {};
      if (body?.job_id) {
        const svc = createServiceClient();
        await svc.from("automation_jobs")
          .update({ status: "failed", last_error: e instanceof Error ? e.message : "Unknown error" })
          .eq("id", body.job_id);
      }
    } catch { /* ignore */ }
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
