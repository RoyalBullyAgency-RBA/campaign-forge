import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const AVATAR_TOOL = {
  type: "function" as const,
  function: {
    name: "fill_avatar",
    description: "Generate realistic sample data for a customer avatar / ICP form.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Creative persona name, e.g. 'Bootstrapped SaaS Founder'" },
        industry: { type: "string" },
        audience_type: { type: "string", description: "e.g. B2B, B2C, DTC, Enterprise" },
        demographics: {
          type: "object",
          description: "3-5 key-value pairs like Age, Location, Income, Education",
          additionalProperties: { type: "string" },
        },
        psychographics: {
          type: "object",
          description: "3-4 key-value pairs like Values, Lifestyle, Motivation",
          additionalProperties: { type: "string" },
        },
        pain_points: { type: "array", items: { type: "string" }, description: "3-5 specific pain points" },
        desires: { type: "array", items: { type: "string" }, description: "3-5 desires" },
        objections: { type: "array", items: { type: "string" }, description: "2-4 buying objections" },
        buying_triggers: { type: "array", items: { type: "string" }, description: "2-4 buying triggers" },
        tone_preferences: {
          type: "object",
          description: "2-3 key-value pairs like Formality, Humor",
          additionalProperties: { type: "string" },
        },
        notes: { type: "string", description: "1-2 sentence internal note about this persona" },
      },
      required: ["name", "industry", "audience_type", "demographics", "psychographics", "pain_points", "desires", "objections", "buying_triggers", "tone_preferences", "notes"],
      additionalProperties: false,
    },
  },
};

const PRODUCT_TOOL = {
  type: "function" as const,
  function: {
    name: "fill_product",
    description: "Generate realistic sample data for a product / offer form.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Creative product name" },
        category: { type: "string", description: "e.g. SaaS, Course, Service, Mobile App" },
        description: { type: "string", description: "2-3 sentence product description" },
        key_features: { type: "array", items: { type: "string" }, description: "4-6 key features" },
        benefits: { type: "array", items: { type: "string" }, description: "3-5 quantified benefits" },
        pricing: { type: "string" },
        usp: { type: "string", description: "Unique selling proposition" },
        offer_details: { type: "string", description: "2-3 sentence offer with guarantees/bonuses" },
        brand_voice: { type: "string" },
        call_to_action: { type: "string" },
        notes: { type: "string" },
      },
      required: ["name", "category", "description", "key_features", "benefits", "pricing", "usp", "offer_details", "brand_voice", "call_to_action", "notes"],
      additionalProperties: false,
    },
  },
};

const CAMPAIGN_TOOL = {
  type: "function" as const,
  function: {
    name: "fill_campaign",
    description: "Generate realistic sample data for a marketing campaign form.",
    parameters: {
      type: "object",
      properties: {
        name: { type: "string", description: "Creative campaign name" },
        objective: { type: "string", description: "1-2 sentence campaign objective with specific goals" },
        notes: { type: "string", description: "1-2 sentence internal campaign notes" },
        channel_mix: {
          type: "array",
          items: { type: "string" },
          description: "2-5 channels from the allowed list",
        },
      },
      required: ["name", "objective", "notes", "channel_mix"],
      additionalProperties: false,
    },
  },
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    // Validate caller is an authenticated user
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const userClient = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { type, channelOptions } = await req.json();
    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    // Fetch admin-managed prompts from DB
    const serviceClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
    );
    const { data: dbPrompts } = await serviceClient
      .from('ai_prompts')
      .select('prompt_key, system_prompt, user_prompt')
      .eq('is_active', true)
      .in('prompt_key', ['sample_avatar', 'sample_product', 'sample_campaign']);

    const promptMap: Record<string, { system_prompt: string | null; user_prompt: string }> = {};
    for (const p of dbPrompts ?? []) {
      promptMap[p.prompt_key] = { system_prompt: p.system_prompt, user_prompt: p.user_prompt };
    }

    let tool: any;
    let systemPrompt: string;
    let userPrompt: string;

    switch (type) {
      case "avatar": {
        tool = AVATAR_TOOL;
        const db = promptMap['sample_avatar'];
        systemPrompt = db?.system_prompt ?? "You are a marketing strategist. Generate creative, realistic, and diverse sample data for a customer avatar / ideal customer profile. Each call should produce a completely different persona from a random industry. Be specific and realistic — avoid generic placeholders. Vary the industries, demographics, and psychographics widely.";
        userPrompt = db?.user_prompt ?? "Generate a single, creative, and realistic sample avatar. Make it unique and different from typical examples.";
        break;
      }
      case "product": {
        tool = PRODUCT_TOOL;
        const db = promptMap['sample_product'];
        systemPrompt = db?.system_prompt ?? "You are a product marketing expert. Generate creative, realistic, and diverse sample data for a product or service. Each call should produce a completely different product from a random category. Be specific with features, benefits, and pricing — avoid generic placeholders. Vary the product types and industries widely.";
        userPrompt = db?.user_prompt ?? "Generate a single, creative, and realistic sample product. Make it unique and different from typical examples.";
        break;
      }
      case "campaign": {
        tool = CAMPAIGN_TOOL;
        const db = promptMap['sample_campaign'];
        systemPrompt = db?.system_prompt ?? `You are a digital marketing strategist. Generate creative, realistic sample data for a marketing campaign. The channel_mix MUST only include channels from this exact list: ${(channelOptions || []).join(", ")}. Pick 2-5 channels from that list. Each call should produce a completely different campaign idea.`;
        // If no DB system prompt, inject channel options into the default
        if (!db?.system_prompt) {
          systemPrompt = `You are a digital marketing strategist. Generate creative, realistic sample data for a marketing campaign. The channel_mix MUST only include channels from this exact list: ${(channelOptions || []).join(", ")}. Pick 2-5 channels from that list. Each call should produce a completely different campaign idea.`;
        }
        userPrompt = db?.user_prompt ?? "Generate a single, creative, and realistic sample campaign. Make it unique and different from typical examples.";
        break;
      }
      default:
        return new Response(JSON.stringify({ error: "Invalid type. Use: avatar, product, or campaign" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
    }

    const schemaInstruction = `\n\nYou MUST respond with ONLY a valid JSON object (no markdown, no code fences) matching this JSON schema:\n${JSON.stringify(tool.function.parameters)}\nFill in ALL required keys with realistic, high-quality content.`;

    const openAIResponse = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: [
          { role: "system", content: systemPrompt + schemaInstruction },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.8,
        max_tokens: 2048,
      }),
    });

    if (!openAIResponse.ok) {
      const errorText = await openAIResponse.text();
      console.error("AI gateway error:", openAIResponse.status, errorText);
      throw new Error(`AI gateway error: ${openAIResponse.status} — ${errorText}`);
    }

    const openAIData = await openAIResponse.json();
    let data: unknown;
    try {
      data = JSON.parse(openAIData.choices[0].message.content);
    } catch {
      console.error("generate-sample-data: AI did not return valid JSON:", openAIData.choices?.[0]?.message?.content);
      throw new Error("AI returned invalid JSON — please try again");
    }

    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-sample-data error:", e);
    return new Response(JSON.stringify({ error: e instanceof Error ? e.message : "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});