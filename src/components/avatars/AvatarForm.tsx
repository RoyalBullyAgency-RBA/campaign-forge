import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { avatarSchema, AvatarFormData, defaultAvatarValues } from "@/lib/schemas/avatar";
import { supabase } from "@/integrations/supabase/client";
import { TagInput } from "@/components/shared/TagInput";
import { KeyValueEditor } from "@/components/shared/KeyValueEditor";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, FlaskConical, Sparkles, HelpCircle } from "lucide-react";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useState, useEffect } from "react";
import { toast } from "sonner";

interface AvatarFormProps {
  initialData?: Partial<AvatarFormData>;
  onSubmit: (data: AvatarFormData) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
  submitLabel?: string;
  onInvalid?: (errors: Record<string, { message?: string }>) => void;
  pendingSuggestions?: { id: number; items: Array<{ field: string; value: unknown }> } | null;
}

export function AvatarForm({ initialData, onSubmit, onCancel, isSubmitting, submitLabel = "Save Avatar", onInvalid, pendingSuggestions }: AvatarFormProps) {
  const [isFillingAI, setIsFillingAI] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors },
  } = useForm<AvatarFormData>({
    resolver: zodResolver(avatarSchema),
    defaultValues: { ...defaultAvatarValues, ...initialData },
  });

  useEffect(() => {
    if (!pendingSuggestions) return;
    pendingSuggestions.items.forEach(({ field, value }) => {
      setValue(field as keyof AvatarFormData, value as any, { shouldValidate: true });
    });
  }, [pendingSuggestions, setValue]);

  const fillSample = async () => {
    setIsFillingAI(true);
    try {
      const { data: funcData, error } = await supabase.functions.invoke("generate-sample-data", {
        body: { type: "avatar" },
      });
      if (error) throw error;
      if (funcData?.error) throw new Error(funcData.error);
      const data = funcData.data;
      Object.entries(data).forEach(([key, val]) => {
        setValue(key as keyof AvatarFormData, val as any, { shouldValidate: true });
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to generate sample data");
    } finally {
      setIsFillingAI(false);
    }
  };

  const painPoints = watch("pain_points");
  const desires = watch("desires");
  const objections = watch("objections");
  const buyingTriggers = watch("buying_triggers");
  const demographics = watch("demographics");
  const psychographics = watch("psychographics");
  const tonePreferences = watch("tone_preferences");

  const FieldHelp = ({ title, description, example }: { title: string; description: string; example: string }) => (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="inline-flex text-muted-foreground hover:text-foreground transition-colors" aria-label={`Help: ${title}`}>
          <HelpCircle className="h-4 w-4" />
        </button>
      </TooltipTrigger>
      <TooltipContent side="top" className="max-w-xs space-y-2">
        <p className="text-xs font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>
        <p className="text-xs text-muted-foreground leading-relaxed">
          <span className="font-medium text-foreground">Example: </span>
          {example}
        </p>
      </TooltipContent>
    </Tooltip>
  );

  return (
    <TooltipProvider delayDuration={200}>
    <form
      onSubmit={handleSubmit(onSubmit, (errs) => onInvalid?.(errs as any))}
      onKeyDown={(e) => {
        if (e.key === "Enter" && (e.target as HTMLElement).tagName === "INPUT" && !e.defaultPrevented) {
          e.preventDefault();
        }
      }}
      className="space-y-6"
    >
      {/* Fill Sample */}
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={fillSample} disabled={isFillingAI} className="border-border gap-1.5 text-xs">
          {isFillingAI ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {isFillingAI ? "Generating..." : "AI Fill Sample"}
        </Button>
      </div>

      {/* Basic Info */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Basic Info</h3>

        <div className="space-y-2">
          <Label className="text-sm text-foreground">Name *</Label>
          <Input {...register("name")} placeholder="e.g. Tech-Savvy Entrepreneur" className="bg-card border-border" />
          {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Industry</Label>
            <Input {...register("industry")} placeholder="e.g. SaaS, E-commerce" className="bg-card border-border" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Audience Type</Label>
            <Input {...register("audience_type")} placeholder="e.g. B2B, B2C, DTC" className="bg-card border-border" />
          </div>
        </div>
      </div>

      {/* Demographics & Psychographics */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Demographics</h3>
          <FieldHelp
            title="Demographics"
            description="Key facts about your avatar's life situation — age, gender, job, income, location, and education. This shapes the tone and vocabulary of all generated content."
            example="Age: 35, Gender: Female, Occupation: Nurse Practitioner, Income: $90k/yr, Location: Dallas TX, Education: Master's Degree"
          />
        </div>
        <p className="text-xs text-muted-foreground">Add key-value pairs like Age → 25-35, Location → USA</p>
        <KeyValueEditor
          value={demographics as Record<string, string>}
          onChange={(v) => setValue("demographics", v, { shouldValidate: true })}
          keyPlaceholder="e.g. Age"
          valuePlaceholder="e.g. 25-35"
        />
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Psychographics</h3>
          <FieldHelp
            title="Psychographics"
            description="The internal world of your avatar — their values, beliefs, personality traits, lifestyle, interests, and worldview. Goes deeper than demographics to explain WHY they buy."
            example="Values: family security and career growth. Personality: analytical, introverted. Interests: personal finance podcasts, hiking, self-improvement books. Believes hard work always pays off."
          />
        </div>
        <p className="text-xs text-muted-foreground">Values, beliefs, lifestyle traits</p>
        <KeyValueEditor
          value={psychographics as Record<string, string>}
          onChange={(v) => setValue("psychographics", v, { shouldValidate: true })}
          keyPlaceholder="e.g. Values"
          valuePlaceholder="e.g. Innovation, Efficiency"
        />
      </div>

      {/* Tags sections */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Pain Points</h3>
          <FieldHelp
            title="Pain Points"
            description="The specific frustrations, struggles, and problems your avatar is actively trying to escape. Each item should be a concrete, felt pain — not a vague category. Add one pain per tag."
            example='"Too many hours doing manual data entry", "Can&apos;t find quality leads", "Team misses deadlines constantly", "Software is too complicated to train new staff"'
          />
        </div>
        <TagInput
          value={painPoints}
          onChange={(v) => setValue("pain_points", v, { shouldValidate: true })}
          placeholder="e.g. Too many tools, No automation"
        />
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Desires</h3>
          <FieldHelp
            title="Desires"
            description="The outcomes, transformations, and feelings your avatar wants to achieve. Frame each as the positive result they're moving toward. Add one desire per tag."
            example='"Close 20 deals per month without cold calling", "Spend evenings with family instead of catching up on work", "Be seen as an authority in my niche", "Have a business that runs without me"'
          />
        </div>
        <TagInput
          value={desires}
          onChange={(v) => setValue("desires", v, { shouldValidate: true })}
          placeholder="e.g. More revenue, Better leads"
        />
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Objections</h3>
          <FieldHelp
            title="Objections"
            description="The doubts, hesitations, or concerns your avatar has before buying. These are the mental blockers your copy must address. Add one objection per tag."
            example={`"It's too expensive for my budget right now", "I've tried tools like this before and they didn't work", "I don't have time to learn something new", "My team won't adopt it"`}
          />
        </div>
        <TagInput
          value={objections}
          onChange={(v) => setValue("objections", v, { shouldValidate: true })}
          placeholder="e.g. Too expensive, Not sure it works"
        />
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Buying Triggers</h3>
          <FieldHelp
            title="Buying Triggers"
            description="The specific moments, events, or emotions that push your avatar to finally take action and buy. What tips them over the edge? Add one trigger per tag."
            example='"Just got a promotion and has budget to spend", "Competitor just launched and pressure is mounting", "Missed a major deadline last week", "Saw a case study from someone exactly like them"'
          />
        </div>
        <TagInput
          value={buyingTriggers}
          onChange={(v) => setValue("buying_triggers", v, { shouldValidate: true })}
          placeholder="e.g. Free trial, Case studies"
        />
      </div>

      {/* Tone Preferences */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Tone Preferences</h3>
          <FieldHelp
            title="Tone Preferences"
            description="How your avatar wants to be spoken to. Use key-value pairs where the key is a tone attribute and the value is your preference or intensity. This controls the voice of all AI-generated content."
            example="Style: conversational and direct | Formality: casual, not corporate | Humor: light but professional | Words to avoid: synergy, leverage, disrupt | Preferred reading level: 8th grade"
          />
        </div>
        <p className="text-xs text-muted-foreground">Communication style for this persona</p>
        <KeyValueEditor
          value={tonePreferences as Record<string, string>}
          onChange={(v) => setValue("tone_preferences", v, { shouldValidate: true })}
          keyPlaceholder="e.g. Formality"
          valuePlaceholder="e.g. Professional but friendly"
        />
      </div>

      {/* Notes */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <h3 className="text-sm font-semibold text-foreground">Notes</h3>
          <FieldHelp
            title="Additional Notes"
            description="Any extra context about this avatar that doesn't fit the structured fields — real customer quotes, interview notes, patterns you've noticed, or nuances that make this avatar unique."
            example="Based on interviews with 12 customers in Q1 2024. This persona tends to research for 2-3 weeks before buying. Responds very well to social proof from peers, especially video testimonials."
          />
        </div>
        <Textarea
          {...register("notes")}
          placeholder="Additional notes about this persona..."
          className="bg-card border-border min-h-[100px] resize-y"
        />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 justify-end">
        <Button type="button" variant="outline" onClick={onCancel} className="border-border">
          Cancel
        </Button>
        <Button type="submit" disabled={isSubmitting} className="gradient-primary text-primary-foreground gap-2">
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
    </TooltipProvider>
  );
}
