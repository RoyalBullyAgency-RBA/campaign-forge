// Random sample data generators for testing forms

const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const pickN = <T>(arr: T[], min: number, max: number): T[] => {
  const n = min + Math.floor(Math.random() * (max - min + 1));
  const shuffled = [...arr].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, n);
};

const NAMES = ["Tech-Savvy Entrepreneur", "Health-Conscious Mom", "Budget Traveler", "Freelance Designer", "Startup Founder", "Fitness Enthusiast", "Remote Worker", "E-commerce Seller", "College Student", "Small Business Owner"];
const INDUSTRIES = ["SaaS", "E-commerce", "Healthcare", "Fintech", "EdTech", "Real Estate", "Marketing", "Fitness", "Travel", "Food & Beverage"];
const AUDIENCE_TYPES = ["B2B", "B2C", "DTC", "Enterprise", "SMB", "Prosumer"];
const PAIN_POINTS = ["Too many tools to manage", "No automation", "High customer churn", "Low conversion rates", "Poor analytics", "Manual data entry", "Slow onboarding", "Expensive software", "Lack of integrations", "No mobile support"];
const DESIRES = ["More revenue", "Better leads", "Time savings", "Automated workflows", "Scalable growth", "Better customer retention", "Higher engagement", "Reduced costs", "Data-driven decisions", "Market leadership"];
const OBJECTIONS = ["Too expensive", "Not sure it works", "Already using a competitor", "Too complex to set up", "Need team buy-in", "No free trial", "Lack of case studies", "Privacy concerns"];
const BUYING_TRIGGERS = ["Free trial available", "Case study results", "Peer recommendations", "Limited-time offer", "Money-back guarantee", "Demo available", "Industry award winner", "Integration with existing tools"];

const PRODUCT_NAMES = ["Growth Suite Pro", "LaunchPad AI", "Catalyst CRM", "StreamLine Analytics", "BrandForge", "PulseMetrics", "NexGen Studio", "Amplify Hub", "DataSphere", "ConvertFlow"];
const CATEGORIES = ["SaaS", "Course", "Service", "Physical Product", "Mobile App", "Plugin", "Template", "Consulting", "Subscription Box"];
const DESCRIPTIONS = [
  "An all-in-one marketing platform that helps businesses automate campaigns, track analytics, and scale revenue.",
  "AI-powered project management tool that predicts deadlines and optimizes team workflows automatically.",
  "A comprehensive CRM solution designed for small businesses to manage leads, deals, and customer relationships.",
  "Data visualization platform that transforms complex datasets into actionable insights with one click.",
  "Brand identity toolkit that generates logos, color palettes, and style guides using machine learning.",
];
const FEATURES = ["AI-powered analytics", "Real-time dashboards", "One-click automation", "Custom integrations", "Team collaboration", "White-label options", "API access", "Mobile app", "24/7 support", "Advanced reporting"];
const BENEFITS = ["3x more leads in 30 days", "50% time savings", "2x ROI within 90 days", "Eliminate manual work", "Scale without hiring", "Reduce churn by 40%", "Increase retention by 60%", "Cut costs by 35%"];
const USPS = ["Only platform with AI-driven predictions", "Rated #1 by G2 users", "Built by marketers, for marketers", "Setup in under 5 minutes", "No credit card required"];
const CTAS = ["Start free trial", "Book a demo", "Get started free", "Try it now", "Join 10,000+ users", "Claim your spot"];
const BRAND_VOICES = ["Bold and confident", "Professional but friendly", "Casual and approachable", "Data-driven and authoritative", "Playful and energetic"];
const PRICING_OPTIONS = ["$97/mo", "$49/mo starter, $149/mo pro", "Free tier + $29/mo premium", "$199/year", "Custom enterprise pricing"];
const OFFER_DETAILS = [
  "14-day free trial, no credit card required. Annual plans include 2 months free plus priority onboarding.",
  "Lifetime deal: Pay once, use forever. Includes all future updates and priority support for 1 year.",
  "30-day money-back guarantee. Bundle with our advanced course for 40% off.",
];

const CAMPAIGN_NAMES = ["Q1 Lead Gen Blitz", "Summer Product Launch", "Holiday Sales Push", "Brand Awareness Sprint", "Retargeting Power Play", "New Feature Announcement", "Customer Win-Back", "Webinar Promo Blast"];
const OBJECTIVES = [
  "Generate 500 qualified leads for the new product launch within 30 days",
  "Increase brand awareness by 40% among target demographic in Q2",
  "Drive 1,000 free trial signups through multi-channel campaign",
  "Re-engage dormant customers with personalized offers and content",
  "Build email list to 10K subscribers with lead magnet campaign",
];
const CAMPAIGN_NOTES = [
  "Focus on video-first content. Coordinate with design team for assets by Friday.",
  "Use testimonials from recent case studies. A/B test headlines across channels.",
  "Budget allocated: $5K. Track CAC closely and optimize weekly.",
  "Align messaging with upcoming product update. Embargo lifts March 20.",
];

export function sampleAvatarData() {
  return {
    name: pick(NAMES),
    industry: pick(INDUSTRIES),
    audience_type: pick(AUDIENCE_TYPES),
    demographics: { "Age": `${20 + Math.floor(Math.random() * 30)}-${40 + Math.floor(Math.random() * 20)}`, "Location": pick(["USA", "UK", "Canada", "Australia", "Germany"]), "Income": pick(["$50K-$80K", "$80K-$120K", "$120K+", "$30K-$50K"]), "Education": pick(["Bachelor's", "Master's", "Self-taught", "MBA"]) },
    psychographics: { "Values": pick(["Innovation", "Efficiency", "Community", "Quality"]), "Lifestyle": pick(["Fast-paced", "Minimalist", "Health-conscious", "Tech-forward"]), "Motivation": pick(["Growth", "Security", "Recognition", "Freedom"]) },
    pain_points: pickN(PAIN_POINTS, 2, 5),
    desires: pickN(DESIRES, 2, 5),
    objections: pickN(OBJECTIONS, 2, 4),
    buying_triggers: pickN(BUYING_TRIGGERS, 2, 4),
    tone_preferences: { "Formality": pick(["Professional but friendly", "Casual", "Formal", "Conversational"]), "Humor": pick(["Light humor OK", "No humor", "Witty", "Playful"]) },
    notes: pick(["Key persona for our enterprise segment.", "Primary target for Q2 campaigns.", "High-value segment — treat with premium messaging.", "Growing segment, needs more research."]),
  };
}

export function sampleProductData() {
  return {
    name: pick(PRODUCT_NAMES),
    category: pick(CATEGORIES),
    description: pick(DESCRIPTIONS),
    key_features: pickN(FEATURES, 3, 6),
    benefits: pickN(BENEFITS, 2, 5),
    pricing: pick(PRICING_OPTIONS),
    usp: pick(USPS),
    offer_details: pick(OFFER_DETAILS),
    brand_voice: pick(BRAND_VOICES),
    call_to_action: pick(CTAS),
    notes: pick(["Flagship product for 2025.", "Launching V2 next month with new features.", "Competitor analysis doc in shared drive.", ""]),
  };
}

export function sampleCampaignData(channelOptions: readonly string[]) {
  return {
    name: pick(CAMPAIGN_NAMES),
    objective: pick(OBJECTIVES),
    notes: pick(CAMPAIGN_NOTES),
    channel_mix: pickN([...channelOptions], 2, 5) as string[],
  };
}
