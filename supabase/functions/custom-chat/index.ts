import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { corsHeaders, createServiceClient, createUserClient, buildPromptVars, buildContextFromVars, buildFileContextSection, loadBrandKit, sanitizeUpstreamError } from "../_shared/utils.ts";
import { validateAgainstSchema } from "../_shared/assetSchemas.ts";
import { loadPeopleProfileContext, PEOPLE_PROFILE_BLOCK_MESSAGE } from "../_shared/peopleProfileContext.ts";

function extractCustomAssetJson(raw: string): unknown | null {
  if (!raw) return null;

  // Strip BOM, whitespace, and non-printable leading characters
  let s = raw.replace(/^[\uFEFF\s]+/, "").replace(/[\uFEFF\s]+$/, "");
  if (!s) return null;

  // 1. Direct parse — happy path with response_format JSON mode.
  try { return JSON.parse(s); } catch { /* try next */ }

  // 2. Defensive: AI accidentally wrapped in a code fence (any tag, or none).
  const fence = s.match(/```(?:[a-zA-Z:_-]+)?\s*([\s\S]*?)```/);
  if (fence) {
    const inner = fence[1].trim();
    try { return JSON.parse(inner); } catch { /* try next */ }
  }

  // 3. Greedy: find the LAST balanced object in the string.
  const lastClose = s.lastIndexOf("}");
  if (lastClose !== -1) {
    let depth = 0;
    for (let i = lastClose; i >= 0; i--) {
      const ch = s[i];
      if (ch === "}") depth++;
      else if (ch === "{") {
        depth--;
        if (depth === 0) {
          const candidate = s.substring(i, lastClose + 1);
          try { return JSON.parse(candidate); } catch { break; }
        }
      }
    }
  }

  return null;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    const userClient = createUserClient(authHeader);
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });

    const { conversation_id, message, campaign_id } = await req.json();
    if (!message || !campaign_id) {
      return new Response(JSON.stringify({ error: "message and campaign_id are required" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const svc = createServiceClient();

    // AUTHORIZATION: verify campaign access via user-scoped client (RLS enforces ownership/team/share).
    const { data: campaignAccess, error: campaignAccessErr } = await userClient
      .from("campaigns")
      .select("id")
      .eq("id", campaign_id)
      .maybeSingle();
    if (campaignAccessErr || !campaignAccess) {
      return new Response(JSON.stringify({ error: "Forbidden: campaign not accessible" }), {
        status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Create or fetch conversation
    let convId = conversation_id;
    if (convId) {
      // Verify conversation belongs to this user AND this campaign.
      const { data: existingConv, error: convFetchErr } = await svc
        .from("chat_conversations")
        .select("id, user_id, campaign_id")
        .eq("id", convId)
        .maybeSingle();
      if (convFetchErr || !existingConv || existingConv.user_id !== user.id || existingConv.campaign_id !== campaign_id) {
        return new Response(JSON.stringify({ error: "Forbidden: conversation not accessible" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {
      const { data: conv, error: convErr } = await svc.from("chat_conversations").insert({
        user_id: user.id,
        campaign_id,
        title: message.slice(0, 80),
      }).select("id").single();
      if (convErr) throw convErr;
      convId = conv.id;
    }

    // Save user message
    await svc.from("chat_messages").insert({ conversation_id: convId, role: "user", content: message });

    // Load full conversation history
    const { data: history } = await svc.from("chat_messages").select("role, content").eq("conversation_id", convId).order("created_at");

    // Load campaign context (safe — access already verified above)
    const { data: campaign } = await svc.from("campaigns").select("*, avatars(*), products(*)").eq("id", campaign_id).single();

    // Block AI generation when the campaign's pinned People Profile is unavailable.
    if ((campaign as any)?.people_profile_access_status === "revoked") {
      return new Response(JSON.stringify({
        error: "The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.",
      }), { status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Load conversation context_config for overridden avatar/product
    const { data: convData } = await svc.from("chat_conversations").select("context_config").eq("id", convId).single();
    const contextConfig = (convData?.context_config ?? {}) as Record<string, string>;

    let avatar = campaign?.avatars;
    let product = campaign?.products;

    if (contextConfig.avatar_id && contextConfig.avatar_id !== campaign?.avatar_id) {
      // Verify caller can access this avatar via RLS.
      const { data: a, error: aErr } = await userClient.from("avatars").select("*").eq("id", contextConfig.avatar_id).maybeSingle();
      if (aErr || !a) {
        return new Response(JSON.stringify({ error: "Forbidden: avatar override not accessible" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      avatar = a;
    }
    if (contextConfig.product_id && contextConfig.product_id !== campaign?.product_id) {
      const { data: p, error: pErr } = await userClient.from("products").select("*").eq("id", contextConfig.product_id).maybeSingle();
      if (pErr || !p) {
        return new Response(JSON.stringify({ error: "Forbidden: product override not accessible" }), {
          status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      product = p;
    }

    const channels = (campaign?.channel_mix as string[]) ?? [];
    const brandKit = await loadBrandKit(svc, (campaign as any)?.brand_kit_id);
    const vars = buildPromptVars(campaign, avatar, product, channels, brandKit);
    let context = buildContextFromVars(vars);

    const fileCtx = await buildFileContextSection(svc, campaign, avatar, product);
    if (fileCtx.section) {
      context = `${context}\n\n${fileCtx.section}`;
    }

    // People Profile (Content Voice) — pinned version only, bounded, appended
    // after campaign/Avatar/Product/Brand context and before task instructions.
    const voice = await loadPeopleProfileContext(svc, campaign as any, null);
    if (voice.status === "blocked") {
      return new Response(JSON.stringify({ error: PEOPLE_PROFILE_BLOCK_MESSAGE }), {
        status: 409, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    if (voice.status === "ok") {
      context = `${context}\n\n${voice.section}`;
      console.log("custom-chat people profile context", JSON.stringify({
        campaign_id: campaign_id,
        people_profile_id: voice.stats.people_profile_id,
        people_profile_version_id: voice.stats.people_profile_version_id,
        files_included: voice.stats.files_included,
        total_chars: voice.stats.total_chars,
      }));
    }

    // Try to load system prompt from ai_prompts table
    const { data: promptRow } = await svc
      .from("ai_prompts")
      .select("system_prompt, user_prompt")
      .eq("prompt_key", "chat_system")
      .eq("is_active", true)
      .maybeSingle();

    const dbPrompt: string | undefined = promptRow?.system_prompt ?? undefined;

    const systemPrompt = dbPrompt
      ? dbPrompt.replace(/\{\{\s*context\s*\}\}/g, context)
      : `You are a structured-output engine that produces marketing deliverables for an existing campaign as JSON.

CAMPAIGN CONTEXT:
${context}

Your entire output is a single JSON object — no prose, no code fences.`;

    const messages = [
      { role: "system", content: systemPrompt },
      ...(history ?? []).map((m: any) => ({ role: m.role, content: m.content })),
    ];

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const aiResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages,
      }),
    });

    if (!aiResponse.ok) {
      const errorText = await aiResponse.text();
      console.error("AI gateway error:", aiResponse.status, errorText);
      return new Response(
        JSON.stringify({ error: `AI gateway error: ${aiResponse.status}` }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const aiJson = await aiResponse.json();
    const fullContent: string = aiJson.choices?.[0]?.message?.content ?? "";


    const { readable, writable } = new TransformStream();
    const writer = writable.getWriter();
    const encoder = new TextEncoder();

    (async () => {
      let assistantMsgId: string | null = null;
      try {
        await writer.write(encoder.encode(`data: ${JSON.stringify({ status: "generating" })}\n\n`));

        if (!fullContent) {
          await svc.from("generation_logs").insert({
            user_id: user.id,
            campaign_id,
            level: "warn",
            event_type: "custom_asset_empty_response",
            message: "AI gateway returned empty content for custom-chat",
            metadata: { model: "google/gemini-2.5-flash", raw: fullContent.slice(0, 1000) },
          });
          await writer.write(encoder.encode(
            `data: ${JSON.stringify({
              status: "failed",
              reason: "empty_response",
              message: "I couldn't generate that asset. Please try rephrasing.",
            })}\n\n`
          ));
          await svc.from("chat_messages").insert({
            conversation_id: convId,
            role: "assistant",
            content: "[failed: I couldn't generate that asset. Please try rephrasing.]",
          });
          return;
        }

        // Insert synthetic assistant message — actual deliverable lives in custom_assets.
        const { data: assistantMsg } = await svc
          .from("chat_messages")
          .insert({ conversation_id: convId, role: "assistant", content: "[asset]" })
          .select("id")
          .single();
        assistantMsgId = assistantMsg?.id ?? null;

        const parsed = extractCustomAssetJson(fullContent);
        if (!parsed) {
          await svc.from("generation_logs").insert({
            user_id: user.id,
            campaign_id,
            level: "warn",
            event_type: "custom_asset_parse_failed",
            message: "Failed to parse JSON from custom-chat response",
            metadata: {
              preview: fullContent.slice(0, 2000),
              full_length: fullContent.length,
              model: "google/gemini-2.5-flash",
            },
          });
          await writer.write(encoder.encode(
            `data: ${JSON.stringify({
              status: "failed",
              reason: "parse_error",
              message: "I couldn't produce that asset cleanly. Please rephrase.",
            })}\n\n`
          ));
          if (assistantMsgId) {
            await svc.from("chat_messages")
              .update({ content: "[failed: I couldn't generate that asset. Please try rephrasing.]" })
              .eq("id", assistantMsgId);
          }
          return;
        }

        const result = validateAgainstSchema("custom_asset", parsed);
        if (!result.valid) {
          await svc.from("generation_logs").insert({
            user_id: user.id,
            campaign_id,
            level: "warn",
            event_type: "custom_asset_validation_failed",
            message: "Custom asset JSON failed schema validation",
            metadata: { errors: result.errors, preview: JSON.stringify(parsed).slice(0, 500) },
          });
          await writer.write(encoder.encode(
            `data: ${JSON.stringify({
              status: "failed",
              reason: "validation_error",
              message: "I couldn't generate a valid asset. Please try rephrasing.",
            })}\n\n`
          ));
          if (assistantMsgId) {
            await svc.from("chat_messages")
              .update({ content: "[failed: I couldn't generate that asset. Please try rephrasing.]" })
              .eq("id", assistantMsgId);
          }
          return;
        }

        const validated: any = parsed;
        const items = Array.isArray(validated.items) ? validated.items : [];
        const hasImages = items.some(
          (it: any) =>
            it &&
            it.image &&
            typeof it.image === "object" &&
            typeof it.image.prompt === "string" &&
            it.image.prompt.trim().length > 0,
        );

        const { data: insertedAsset, error: insertErr } = await svc
          .from("custom_assets")
          .insert({
            user_id: user.id,
            campaign_id,
            conversation_id: convId,
            chat_message_id: assistantMsgId,
            title: validated.title,
            custom_type_label: validated.custom_type_label,
            content: "",
            structured_content: validated,
            source: "chat_auto",
            images_status: hasImages ? "queued" : "none",
          })
          .select("id, custom_type_label")
          .single();

        if (insertErr) {
          await svc.from("generation_logs").insert({
            user_id: user.id,
            campaign_id,
            level: "error",
            event_type: "custom_asset_insert_failed",
            message: "Failed to insert custom_assets row",
            metadata: { error: insertErr.message },
          });
          await writer.write(encoder.encode(
            `data: ${JSON.stringify({
              status: "failed",
              reason: "insert_error",
              message: "I couldn't save that asset. Please try again.",
            })}\n\n`
          ));
          if (assistantMsgId) {
            await svc.from("chat_messages")
              .update({ content: "[failed: I couldn't save that asset. Please try again.]" })
              .eq("id", assistantMsgId);
          }
          return;
        }

        if (insertedAsset) {
          let imageJobId: string | null = null;
          if (hasImages) {
            // Create a job row so it appears in the generation queue page
            const { data: imageJob } = await svc
              .from("automation_jobs")
              .insert({
                user_id: user.id,
                campaign_id,
                job_type: "custom_asset_image",
                idempotency_key: `custom_asset_image:${insertedAsset.id}`,
                status: "queued",
                payload: { custom_asset_id: insertedAsset.id },
              })
              .select("id")
              .single();
            imageJobId = imageJob?.id ?? null;
            // The automation-worker (cron-triggered) will dispatch the queued custom_asset_image
            // job to generate-custom-asset-images using the service role. No direct invocation here.
          }

          const eventLine = `data: ${JSON.stringify({
            custom_asset_created: {
              id: insertedAsset.id,
              label: insertedAsset.custom_type_label,
              chat_message_id: assistantMsgId,
            },
          })}\n\n`;
          await writer.write(encoder.encode(eventLine));
        }
      } catch (e) {
        console.error("Stream processing error:", e);
        try {
          await writer.write(encoder.encode(
            `data: ${JSON.stringify({
              status: "failed",
              reason: "exception",
              message: "I encountered an error. Please try again.",
            })}\n\n`
          ));
        } catch { /* ignore */ }
        try {
          if (assistantMsgId) {
            await svc.from("chat_messages")
              .update({ content: "[failed: I encountered an error. Please try again.]" })
              .eq("id", assistantMsgId);
          } else {
            await svc.from("chat_messages").insert({
              conversation_id: convId,
              role: "assistant",
              content: "[failed: I encountered an error. Please try again.]",
            });
          }
        } catch { /* ignore */ }
      } finally {
        await writer.close();
      }
    })();

    return new Response(readable, {
      headers: {
        ...corsHeaders,
        "Content-Type": "text/event-stream",
        "X-Conversation-Id": convId,
      },
    });
  } catch (e) {
    console.error("custom-chat error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
