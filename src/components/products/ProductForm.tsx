import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { productSchema, ProductFormData, defaultProductValues } from "@/lib/schemas/product";
import { supabase } from "@/integrations/supabase/client";
import { TagInput } from "@/components/shared/TagInput";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, FlaskConical, Sparkles } from "lucide-react";
import { useState, useEffect } from "react";
import { toast } from "sonner";

interface ProductFormProps {
  initialData?: Partial<ProductFormData>;
  onSubmit: (data: ProductFormData) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
  submitLabel?: string;
  pendingSuggestions?: { id: number; items: Array<{ field: string; value: unknown }> } | null;
}

export function ProductForm({ initialData, onSubmit, onCancel, isSubmitting, submitLabel = "Save Product", pendingSuggestions }: ProductFormProps) {
  const [isFillingAI, setIsFillingAI] = useState(false);

  const {
    register,
    handleSubmit,
    setValue,
    watch,
    formState: { errors },
  } = useForm<ProductFormData>({
    resolver: zodResolver(productSchema),
    defaultValues: { ...defaultProductValues, ...initialData },
  });

  useEffect(() => {
    if (!pendingSuggestions) return;
    pendingSuggestions.items.forEach(({ field, value }) => {
      setValue(field as keyof ProductFormData, value as any, { shouldValidate: true });
    });
  }, [pendingSuggestions, setValue]);

  const fillSample = async () => {
    setIsFillingAI(true);
    try {
      const { data: funcData, error } = await supabase.functions.invoke("generate-sample-data", {
        body: { type: "product" },
      });
      if (error) throw error;
      if (funcData?.error) throw new Error(funcData.error);
      const data = funcData.data;
      Object.entries(data).forEach(([key, val]) => {
        setValue(key as keyof ProductFormData, val as any, { shouldValidate: true });
      });
    } catch (err: any) {
      toast.error(err.message || "Failed to generate sample data");
    } finally {
      setIsFillingAI(false);
    }
  };

  const keyFeatures = watch("key_features");
  const benefits = watch("benefits");

  return (
    <form onSubmit={handleSubmit(onSubmit)} className="space-y-6">
      {/* Fill Sample */}
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={fillSample} disabled={isFillingAI} className="border-border gap-1.5 text-xs">
          {isFillingAI ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {isFillingAI ? "Generating..." : "AI Fill Sample"}
        </Button>
      </div>

      {/* Basic */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Basic Info</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Name *</Label>
            <Input {...register("name")} placeholder="e.g. Growth Suite Pro" className="bg-card border-border" />
            {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Category</Label>
            <Input {...register("category")} placeholder="e.g. SaaS, Course, Service" className="bg-card border-border" />
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-sm text-foreground">Description *</Label>
          <Textarea {...register("description")} placeholder="What does this product do? Who is it for?" className="bg-card border-border min-h-[100px] resize-y" />
          {errors.description && <p className="text-xs text-destructive">{errors.description.message}</p>}
        </div>
      </div>

      {/* Features & Benefits */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Key Features</h3>
        <p className="text-xs text-muted-foreground">Add the standout features of your product</p>
        <TagInput
          value={keyFeatures}
          onChange={(v) => setValue("key_features", v, { shouldValidate: true })}
          placeholder="e.g. AI-powered analytics"
        />
      </div>

      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Benefits</h3>
        <p className="text-xs text-muted-foreground">What outcomes does the customer get?</p>
        <TagInput
          value={benefits}
          onChange={(v) => setValue("benefits", v, { shouldValidate: true })}
          placeholder="e.g. 3x more leads in 30 days"
        />
      </div>

      {/* Marketing */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Marketing Details</h3>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Pricing</Label>
            <Input {...register("pricing")} placeholder="e.g. $97/mo, Free trial" className="bg-card border-border" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">USP</Label>
            <Input {...register("usp")} placeholder="Unique selling proposition" className="bg-card border-border" />
          </div>
        </div>
        <div className="space-y-2">
          <Label className="text-sm text-foreground">Offer Details</Label>
          <Textarea {...register("offer_details")} placeholder="Describe the full offer, bonuses, guarantees..." className="bg-card border-border min-h-[80px] resize-y" />
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Brand Voice</Label>
            <Input {...register("brand_voice")} placeholder="e.g. Bold, confident, playful" className="bg-card border-border" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Call to Action</Label>
            <Input {...register("call_to_action")} placeholder="e.g. Start free trial" className="bg-card border-border" />
          </div>
        </div>
      </div>

      {/* Notes */}
      <div className="glass-panel rounded-xl p-5 space-y-4">
        <h3 className="text-sm font-semibold text-foreground">Notes</h3>
        <Textarea {...register("notes")} placeholder="Internal notes about this product..." className="bg-card border-border min-h-[80px] resize-y" />
      </div>

      {/* Actions */}
      <div className="flex items-center gap-3 justify-end">
        <Button type="button" variant="outline" onClick={onCancel} className="border-border">Cancel</Button>
        <Button type="submit" disabled={isSubmitting} className="gradient-primary text-primary-foreground gap-2">
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}
