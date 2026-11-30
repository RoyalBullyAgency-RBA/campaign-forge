import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { ASSET_TYPE_OPTIONS } from "@/lib/schemas/campaign";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Loader2, Sparkles, Palette } from "lucide-react";

const editSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(150),
  objective: z.string().trim().max(2000).optional().default(""),
  notes: z.string().trim().max(2000).optional().default(""),
});

interface EditData { name: string; objective?: string; notes?: string; brand_kit_id?: string | null }

interface Props {
  initialData: { name: string; objective: string | null; notes: string | null; brand_kit_id?: string | null };
  onSubmit: (data: EditData) => Promise<void>;
  onCancel: () => void;
  isSubmitting: boolean;
}

export function CampaignEditForm({ initialData, onSubmit, onCancel, isSubmitting }: Props) {
  const { user } = useAuth();
  const [isFillingAI, setIsFillingAI] = useState(false);
  const [brandKitId, setBrandKitId] = useState<string | null>(initialData.brand_kit_id ?? null);
  const { register, handleSubmit, setValue, formState: { errors } } = useForm<EditData>({
    resolver: zodResolver(editSchema),
    defaultValues: { name: initialData.name, objective: initialData.objective ?? "", notes: initialData.notes ?? "" },
  });

  const { data: brandKits = [] } = useQuery({
    queryKey: ["brand-kits", user?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from("brand_kits")
        .select("id, name, is_default")
        .eq("owner_id", user!.id)
        .order("is_default", { ascending: false })
        .order("name");
      return data ?? [];
    },
    enabled: !!user,
  });

  const fillSample = async () => {
    setIsFillingAI(true);
    try {
      const { data: funcData, error } = await supabase.functions.invoke("generate-sample-data", {
        body: { type: "campaign", channelOptions: ASSET_TYPE_OPTIONS.map((o) => o.label) },
      });
      if (error) throw error;
      if (funcData?.error) throw new Error(funcData.error);
      const d = funcData.data;
      setValue("name", d.name, { shouldValidate: true });
      setValue("objective", d.objective, { shouldValidate: true });
      setValue("notes", d.notes, { shouldValidate: true });
    } catch (err: any) {
      toast.error(err.message || "Failed to generate sample data");
    } finally {
      setIsFillingAI(false);
    }
  };

  const handleFormSubmit = handleSubmit(async (data) => {
    await onSubmit({ ...data, brand_kit_id: brandKitId });
  });

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4">
      <div className="flex justify-end">
        <Button type="button" variant="outline" size="sm" onClick={fillSample} disabled={isFillingAI} className="border-border gap-1.5 text-xs">
          {isFillingAI ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {isFillingAI ? "Generating..." : "AI Fill Sample"}
        </Button>
      </div>
      <div className="space-y-2">
        <Label className="text-sm text-foreground">Name *</Label>
        <Input {...register("name")} className="bg-card border-border" />
        {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
      </div>
      <div className="space-y-2">
        <Label className="text-sm text-foreground">Objective</Label>
        <Textarea {...register("objective")} className="bg-card border-border min-h-[80px] resize-y" />
      </div>
      <div className="space-y-2">
        <Label className="text-sm text-foreground">Notes</Label>
        <Textarea {...register("notes")} className="bg-card border-border min-h-[60px] resize-y" />
      </div>
      <div className="space-y-2">
        <Label className="text-sm text-foreground flex items-center gap-2"><Palette className="h-3.5 w-3.5 text-primary" /> Brand Kit</Label>
        <select
          value={brandKitId ?? ""}
          onChange={(e) => { setBrandKitId(e.target.value || null); }}
          className="w-full bg-card border border-border rounded-md text-sm text-foreground px-2 py-2"
        >
          <option value="">None</option>
          {brandKits.map((k: any) => (
            <option key={k.id} value={k.id}>{k.name}{k.is_default ? " (default)" : ""}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3 justify-end">
        <Button type="button" variant="outline" onClick={onCancel} className="border-border">Cancel</Button>
        <Button type="submit" disabled={isSubmitting} className="gradient-primary text-primary-foreground gap-2">
          {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Save
        </Button>
      </div>
    </form>
  );
}
