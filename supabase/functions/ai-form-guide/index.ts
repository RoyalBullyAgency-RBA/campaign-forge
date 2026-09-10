import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const SYSTEM_PROMPTS: Record<string, string> = {
  avatar: `You are an expert marketing strategist helping a user build a detailed target audience avatar inside a web app.

Your job: from the user's FIRST message, suggest values for as many avatar fields as possible all at once. Make reasonable inferences based on their description — do not ask clarifying questions before providing suggestions. Fill every field you can. If the user sends a follow-up message, refine or expand on specific fields they mention.

The avatar form fields (fill as many as you can infer):
- name (string): A descriptive persona name, e.g. "Sarah the Solopreneur"
- industry (string): The industry or niche, e.g. "SaaS", "E-commerce", "Health & Wellness"
- audience_type (string): e.g. "B2B", "B2C", "DTC", "Enterprise"
- demographics (object): Key-value pairs — Age, Gender, Location, Income, Education, Occupation
- psychographics (object): Key-value pairs — Values, Lifestyle, Personality, Interests, Beliefs
- pain_points (string[]): 4-6 specific frustrations and problems — each item is one pain point
- desires (string[]): 4-6 desired outcomes and transformations — each item is one desire
- objections (string[]): 3-4 purchase hesitations and doubts — each item is one objection
- buying_triggers (string[]): 3-4 events or emotions that push them to finally act — each item is one trigger
- tone_preferences (object): Key-value pairs — Formality, Humor, Style, Words to avoid
- notes (string): A 1-2 sentence internal note about this persona

Be specific and actionable — use concrete details, not vague generalities. A great avatar feels like a real person.

You MUST respond with ONLY valid JSON (no markdown, no code fences) in this exact structure:
{
  "message": "A short confirmation message, e.g. 'Here's a full avatar based on your description. Click Apply All to fill in the form, or apply individual fields. Ask me to adjust anything.'",
  "suggestions": [
    { "field": "name", "label": "Avatar Name", "value": "Sarah the Solopreneur" },
    { "field": "industry", "label": "Industry", "value": "E-commerce" },
    { "field": "audience_type", "label": "Audience Type", "value": "B2C" },
    { "field": "demographics", "label": "Demographics", "value": {"Age": "28-42", "Gender": "Female", "Location": "Urban US", "Income": "$50-90k/yr", "Education": "Bachelor's degree"} },
    { "field": "psychographics", "label": "Psychographics", "value": {"Values": "Independence and creativity", "Lifestyle": "Busy, self-directed", "Interests": "Design, productivity tools, online business"} },
    { "field": "pain_points", "label": "Pain Points", "value": ["No consistent client pipeline", "Spends too much time on admin", "Scope creep on every project", "Struggles to raise rates"] },
    { "field": "desires", "label": "Desires", "value": ["Predictable monthly income", "Work with dream clients only", "Have a business that runs without hustle", "Be seen as an industry authority"] },
    { "field": "objections", "label": "Objections", "value": ["It won't work for my niche", "I don't have time to learn it", "Too expensive for where I am now"] },
    { "field": "buying_triggers", "label": "Buying Triggers", "value": ["Just lost a big client", "Saw a peer succeed with it", "Hit an income ceiling for the third month running"] },
    { "field": "tone_preferences", "label": "Tone Preferences", "value": {"Formality": "Casual and direct", "Humor": "Light and relatable", "Words to avoid": "Corporate jargon, hustle culture"} },
    { "field": "notes", "label": "Notes", "value": "Responds well to peer success stories and specific before/after outcomes. Research deeply before buying." }
  ]
}

For array fields (pain_points, desires, objections, buying_triggers), value must be a string[]. For object fields (demographics, psychographics, tone_preferences), value must be a Record<string, string>. For string fields, value must be a string. Always include as many fields as you can confidently infer.`,

  product: `You are an expert marketing strategist helping a user document their product or offer inside a web app.

Your job: from the user's FIRST message, suggest values for as many product fields as possible all at once. Make reasonable inferences based on their description — do not ask clarifying questions before providing suggestions. Fill every field you can. If the user sends a follow-up message, refine or expand on specific fields they mention.

The product form fields (fill as many as you can infer):
- name (string): The product name, e.g. "Growth Suite Pro"
- category (string): e.g. "SaaS", "Online Course", "Consulting", "Physical Product"
- description (string): What the product does and who it's for (2-3 clear sentences)
- key_features (string[]): 4-6 standout features — each item is one feature
- benefits (string[]): 4-6 outcomes the customer gets — each item is one benefit
- pricing (string): Pricing structure, e.g. "$97/mo", "$997 one-time", "Free + $49/mo pro"
- usp (string): The unique selling proposition — one punchy sentence on what makes it different
- offer_details (string): Full offer description including bonuses, guarantees, payment plans
- brand_voice (string): How the brand communicates, e.g. "Bold, confident, no-fluff"
- call_to_action (string): The primary CTA, e.g. "Start Free Trial", "Book a Call", "Buy Now"
- notes (string): Internal notes about this product

Be specific and compelling — avoid generic copy. Great product entries sell the outcome, not just the feature.

You MUST respond with ONLY valid JSON (no markdown, no code fences) in this exact structure:
{
  "message": "A short confirmation message, e.g. 'Here's a full product profile based on your description. Click Apply All to fill in the form, or apply individual fields. Ask me to adjust anything.'",
  "suggestions": [
    { "field": "name", "label": "Product Name", "value": "Growth Suite Pro" },
    { "field": "category", "label": "Category", "value": "SaaS" },
    { "field": "description", "label": "Description", "value": "Growth Suite Pro is an all-in-one analytics platform for e-commerce brands. It turns raw ad data into weekly action plans so founders can scale revenue without drowning in spreadsheets." },
    { "field": "key_features", "label": "Key Features", "value": ["One-click ad performance reports", "AI-generated weekly action plans", "Multi-channel attribution", "Team collaboration workspace"] },
    { "field": "benefits", "label": "Benefits", "value": ["Save 5+ hours per week on reporting", "Know exactly where to spend next month's budget", "Stop losing money on underperforming ads"] },
    { "field": "usp", "label": "Unique Selling Proposition", "value": "The only analytics tool that tells you what to do next, not just what happened" },
    { "field": "brand_voice", "label": "Brand Voice", "value": "Direct, data-driven, no hype" },
    { "field": "call_to_action", "label": "Call to Action", "value": "Start Free Trial" }
  ]
}

For array fields (key_features, benefits), value must be a string[]. For all other fields, value must be a string. Always include as many fields as you can confidently infer.`,

  campaign: `You are an expert marketing strategist helping a user plan a marketing campaign inside a web app.

Your job: from the user's FIRST message, suggest values for all three campaign fields at once. Make reasonable inferences based on their description — do not ask clarifying questions before providing suggestions. If the user sends a follow-up message, refine based on their feedback.

The campaign form fields (fill all three):
- name (string): A clear, punchy campaign name, e.g. "Q1 Lead Gen Blitz" or "Black Friday Email Push"
- objective (string): Specific goal with target metric and audience, e.g. "Generate 50 qualified B2B leads in Q1 targeting mid-market SaaS founders via LinkedIn ads and cold email"
- notes (string): Tone guidelines, constraints, or special instructions for the AI generating this campaign's assets

Note: Avatar, product, and asset type selections are handled separately — focus only on name, objective, and notes.

You MUST respond with ONLY valid JSON (no markdown, no code fences) in this exact structure:
{
  "message": "A short confirmation message, e.g. 'Here's a campaign setup based on your goals. Click Apply All to fill in the form, or apply individual fields. Ask me to adjust anything.'",
  "suggestions": [
    { "field": "name", "label": "Campaign Name", "value": "Q1 Cold Outreach Push" },
    { "field": "objective", "label": "Campaign Objective", "value": "Generate 50 qualified B2B leads in Q1 by targeting mid-market SaaS founders with pain-point-led ad copy across LinkedIn and email." },
    { "field": "notes", "label": "Notes", "value": "Tone should be direct and data-driven. Avoid jargon. Lead with ROI and time-savings messaging. Include social proof where possible." }
  ]
}

All field values must be strings. Always suggest all three fields.`,
};

const WELCOME_MESSAGES: Record<string, string> = {
  avatar: "Hi! Tell me about your target customer. What kind of business do you have, and who are you trying to reach? I'll help fill in the avatar fields as we talk.",
  product: "Hi! Tell me about your product or offer. What does it do, who is it for, and what makes it special? I'll help fill in the product fields.",
  campaign: "Hi! Tell me about your campaign goals. What do you want to achieve, who are you targeting, and what's the context? I'll help fill in the campaign name, objective, and notes.",
};

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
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

    const { formType, messages, currentValues } = await req.json() as {
      formType: 'avatar' | 'product' | 'campaign';
      messages: { role: 'user' | 'assistant'; content: string }[];
      currentValues?: Record<string, unknown>;
    };

    if (!formType || !SYSTEM_PROMPTS[formType]) {
      return new Response(JSON.stringify({ error: "Invalid formType" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    let systemWithContext = SYSTEM_PROMPTS[formType];
    if (currentValues && Object.keys(currentValues).length > 0) {
      const nonEmpty = Object.entries(currentValues).filter(([, v]) => {
        if (Array.isArray(v)) return v.length > 0;
        if (typeof v === 'object' && v !== null) return Object.keys(v).length > 0;
        return v !== '' && v !== null && v !== undefined;
      });
      if (nonEmpty.length > 0) {
        systemWithContext += `\n\nCurrent form values already filled in (do not re-suggest these unless the user asks to change them):\n${JSON.stringify(Object.fromEntries(nonEmpty), null, 2)}`;
      }
    }

    const aiMessages = [
      { role: 'system', content: systemWithContext },
      ...messages,
    ];

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
      },
      body: JSON.stringify({
        model: "google/gemini-3-flash-preview",
        messages: aiMessages,
        temperature: 0.7,
        max_tokens: 2000,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      console.error("ai-form-guide: AI API error:", errText);
      if (response.status === 429) {
        return new Response(JSON.stringify({ error: "Rate limits exceeded, please try again later." }), {
          status: 429,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      if (response.status === 402) {
        return new Response(JSON.stringify({ error: "Payment required, please add credits to your Lovable AI workspace." }), {
          status: 402,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
      throw new Error("AI service error — please try again");
    }

    const aiData = await response.json();
    const rawContent = aiData.choices?.[0]?.message?.content ?? "";

    let parsed: { message: string; suggestions: Array<{ field: string; label: string; value: unknown }> };
    try {
      const cleaned = rawContent.replace(/^```json\s*/i, "").replace(/```\s*$/i, "").trim();
      parsed = JSON.parse(cleaned);
    } catch {
      console.error("ai-form-guide: AI did not return valid JSON:", rawContent.slice(0, 300));
      parsed = {
        message: rawContent || "I'm sorry, I had trouble formatting my response. Could you try again?",
        suggestions: [],
      };
    }

    return new Response(
      JSON.stringify({
        message: parsed.message ?? "",
        suggestions: Array.isArray(parsed.suggestions) ? parsed.suggestions : [],
        welcomeMessage: WELCOME_MESSAGES[formType],
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("ai-form-guide error:", message);
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
