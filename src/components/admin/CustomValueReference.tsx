import { useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Copy, Check, Megaphone, UserCircle, Package, Image, FileText } from "lucide-react";
import { toast } from "sonner";

interface CustomValue {
  key: string;
  label: string;
  description: string;
}

interface ValueCategory {
  name: string;
  icon: React.ReactNode;
  color: string;
  values: CustomValue[];
}

const CUSTOM_VALUE_CATEGORIES: ValueCategory[] = [
  {
    name: "Campaign",
    icon: <Megaphone className="h-3.5 w-3.5" />,
    color: "text-blue-400",
    values: [
      { key: "{{campaign_name}}", label: "Campaign Name", description: "Name of the campaign" },
      { key: "{{campaign_objective}}", label: "Objective", description: "Campaign objective/goal" },
      { key: "{{campaign_channels}}", label: "Channels", description: "Selected channels (comma-separated)" },
      { key: "{{campaign_notes}}", label: "Notes", description: "Campaign notes" },
    ],
  },
  {
    name: "Avatar",
    icon: <UserCircle className="h-3.5 w-3.5" />,
    color: "text-purple-400",
    values: [
      { key: "{{avatar_name}}", label: "Avatar Name", description: "Target persona name" },
      { key: "{{avatar_industry}}", label: "Industry", description: "Target industry" },
      { key: "{{avatar_audience_type}}", label: "Audience Type", description: "B2B, B2C, DTC, etc." },
      { key: "{{avatar_demographics}}", label: "Demographics", description: "Age, location, income, etc." },
      { key: "{{avatar_psychographics}}", label: "Psychographics", description: "Values, lifestyle, motivation" },
      { key: "{{avatar_pain_points}}", label: "Pain Points", description: "List of pain points" },
      { key: "{{avatar_desires}}", label: "Desires", description: "List of desires" },
      { key: "{{avatar_objections}}", label: "Objections", description: "Buying objections" },
      { key: "{{avatar_buying_triggers}}", label: "Buying Triggers", description: "Purchase triggers" },
      { key: "{{avatar_tone_preferences}}", label: "Tone Preferences", description: "Preferred tone/voice" },
    ],
  },
  {
    name: "Product",
    icon: <Package className="h-3.5 w-3.5" />,
    color: "text-green-400",
    values: [
      { key: "{{product_name}}", label: "Product Name", description: "Product/service name" },
      { key: "{{product_category}}", label: "Category", description: "Product category" },
      { key: "{{product_description}}", label: "Description", description: "Full product description" },
      { key: "{{product_key_features}}", label: "Key Features", description: "List of key features" },
      { key: "{{product_benefits}}", label: "Benefits", description: "List of benefits" },
      { key: "{{product_pricing}}", label: "Pricing", description: "Pricing details" },
      { key: "{{product_usp}}", label: "USP", description: "Unique selling proposition" },
      { key: "{{product_offer_details}}", label: "Offer Details", description: "Offer/promotion details" },
      { key: "{{product_brand_voice}}", label: "Brand Voice", description: "Tone and style" },
      { key: "{{product_call_to_action}}", label: "CTA", description: "Call to action" },
    ],
  },
  {
    name: "Context (Auto-built)",
    icon: <FileText className="h-3.5 w-3.5" />,
    color: "text-amber-400",
    values: [
      { key: "{{context}}", label: "Full Context", description: "Auto-built context block with all campaign, avatar & product data" },
    ],
  },
  {
    name: "Image Generation",
    icon: <Image className="h-3.5 w-3.5" />,
    color: "text-pink-400",
    values: [
      { key: "{{brand_context}}", label: "Brand Context", description: "Brand name, category, voice, audience" },
      { key: "{{text_snippet}}", label: "Text Snippet", description: "Relevant text from the generated asset" },
      { key: "{{variation_number}}", label: "Variation #", description: "Current variation number (1-based)" },
    ],
  },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(text);
    setCopied(true);
    toast.success("Copied to clipboard");
    setTimeout(() => { setCopied(false); }, 2000);
  };

  return (
    <button onClick={handleCopy} className="text-muted-foreground hover:text-foreground transition-colors shrink-0">
      {copied ? <Check className="h-3 w-3 text-green-400" /> : <Copy className="h-3 w-3" />}
    </button>
  );
}

export function CustomValueReference() {
  return (
    <div className="space-y-3 sticky top-6">
      <h3 className="text-sm font-semibold text-foreground">Custom Values</h3>
      <p className="text-xs text-muted-foreground">
        Click to copy a variable, then paste it into any prompt. Values are automatically replaced with real data during generation.
      </p>

      {CUSTOM_VALUE_CATEGORIES.map((category) => (
        <Card key={category.name} className="bg-card border-border">
          <CardHeader className="pb-2 pt-3 px-3">
            <CardTitle className="text-xs flex items-center gap-2">
              <span className={category.color}>{category.icon}</span>
              {category.name}
              <Badge variant="secondary" className="text-[10px] px-1.5 py-0 ml-auto">{category.values.length}</Badge>
            </CardTitle>
          </CardHeader>
          <CardContent className="px-3 pb-3 space-y-1">
            {category.values.map((v) => (
              <div
                key={v.key}
                className="flex items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors group"
              >
                <code className="text-[11px] font-mono text-primary shrink-0">{v.key}</code>
                <span className="text-[10px] text-muted-foreground flex-1 truncate">{v.description}</span>
                <CopyButton text={v.key} />
              </div>
            ))}
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
