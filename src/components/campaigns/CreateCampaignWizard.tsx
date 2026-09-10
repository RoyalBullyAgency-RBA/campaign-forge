import { useState, useRef } from "react";
import { useLocation } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useQuery } from "@tanstack/react-query";
import { ASSET_TYPE_OPTIONS, GENERAL_ASSET_OPTIONS, INPUT_TYPES, CampaignFormData } from "@/lib/schemas/campaign";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Loader2, ArrowLeft, ArrowRight, Users, Package, Megaphone, Upload, Check, X, Sparkles, Palette, Mic } from "lucide-react";
import { AiFormGuide } from "@/components/shared/AiFormGuide";
import { fetchSelectablePeopleProfiles } from "@/lib/peopleProfilesApi";
import { usePeopleConnection } from "@/hooks/usePeopleProfiles";
import { toast } from "sonner";

interface Props {
  onComplete: (campaignId: string) => void;
  onCancel: () => void;
}

const STEPS = ["Avatar", "Content Voice", "Product", "Details", "Channels", "Inputs", "Context Files", "Review"] as const;

export function CreateCampaignWizard({ onComplete, onCancel }: Props) {
  const { user, profile } = useAuth();
  const location = useLocation();
  const [step, setStep] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const [form, setForm] = useState<CampaignFormData & { inputFiles: { file: File; type: string }[]; included_avatar_file_ids: string[]; included_team_file_ids: string[]; brand_kit_id: string | null; people_profile_version_id: string | null }>({
    name: "", avatar_id: "", product_id: "", objective: "", channel_mix: GENERAL_ASSET_OPTIONS.map((o) => o.value) as string[], generation_mode: "full", notes: "",
    inputFiles: [],
    included_avatar_file_ids: [],
    included_team_file_ids: [],
    brand_kit_id: null,
    people_profile_version_id: null,
  });


  const { data: avatars = [] } = useQuery({
    queryKey: ["avatars", user?.id],
    queryFn: async () => { const { data } = await supabase.from("avatars").select("id, name, industry").order("name"); return data ?? []; },
    enabled: !!user,
  });

  const { data: products = [] } = useQuery({
    queryKey: ["products", user?.id],
    queryFn: async () => { const { data } = await supabase.from("products").select("id, name, category").order("name"); return data ?? []; },
    enabled: !!user,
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

  // Default brand_kit_id to the user's default kit once loaded
  if (form.brand_kit_id === null && brandKits.length > 0) {
    const def = brandKits.find((k: any) => k.is_default);
    if (def) {
      // schedule update via setForm but avoid mid-render setState by using a microtask
      queueMicrotask(() => setForm((prev) => (prev.brand_kit_id === null ? { ...prev, brand_kit_id: def.id } : prev)));
    }
  }


  const activeTeamId = profile?.active_team_id ?? null;

  // --- Content Voice (People Profiles) ---
  const { data: peopleConnection } = usePeopleConnection();
  const peopleConnectionStatus = peopleConnection?.connection?.status ?? null;
  const { data: voiceProfiles = [], isLoading: voiceLoading } = useQuery({
    queryKey: ["people-selectable", activeTeamId, peopleConnectionStatus],
    enabled: !!activeTeamId,
    queryFn: () => fetchSelectablePeopleProfiles(activeTeamId!, peopleConnectionStatus),
  });

  // A preselected profile (from "Use in new campaign") is only honoured when the
  // profile is still readable and Ready for the active team right now.
  const preselectedProfileId = (location.state as any)?.peopleProfileId as string | undefined;
  const [preselectApplied, setPreselectApplied] = useState(false);
  if (!preselectApplied && preselectedProfileId && voiceProfiles.length > 0) {
    const match = voiceProfiles.find((p) => p.id === preselectedProfileId);
    queueMicrotask(() => {
      setPreselectApplied(true);
      if (match) setForm((prev) => ({ ...prev, people_profile_version_id: match.current_version_id }));
    });
  }

  const selectedVoice = voiceProfiles.find((p) => p.current_version_id === form.people_profile_version_id) ?? null;

  const { data: avatarFiles = [] } = useQuery({
    queryKey: ["avatar-files", form.avatar_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("avatar_files")
        .select("id, file_name, mime_type, size_bytes, extraction_status")
        .eq("avatar_id", form.avatar_id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!form.avatar_id,
  });

  const { data: teamFiles = [] } = useQuery({
    queryKey: ["team-files", activeTeamId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("team_files")
        .select("id, file_name, mime_type, size_bytes, extraction_status")
        .eq("team_id", activeTeamId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data ?? [];
    },
    enabled: !!activeTeamId,
  });

  // Default-select all usable team files when entering the context-files step
  const seedDefaultsForStep5 = () => {
    const usableTeam = teamFiles.filter((f: any) =>
      ["complete", "unsupported"].includes(f.extraction_status)
    ).map((f: any) => f.id);
    setForm((prev) => ({
      ...prev,
      included_team_file_ids: prev.included_team_file_ids.length === 0 ? usableTeam : prev.included_team_file_ids,
    }));
  };

  const set = (patch: Partial<typeof form>) => setForm((prev) => ({ ...prev, ...patch }));

  const canNext = () => {
    if (step === 0) return !!form.avatar_id;
    if (step === 2) return !!form.product_id;
    if (step === 3) return form.name.trim().length > 0;
    if (step === 4) return form.channel_mix.length > 0;
    return true;
  };

  const toggleChannel = (ch: string) => {
    set({ channel_mix: form.channel_mix.includes(ch) ? form.channel_mix.filter((c) => c !== ch) : [...form.channel_mix, ch] });
  };

  const addFile = (file: File, type: string) => {
    set({ inputFiles: [...form.inputFiles, { file, type }] });
  };
  const removeFile = (idx: number) => {
    set({ inputFiles: form.inputFiles.filter((_, i) => i !== idx) });
  };

  const [selectedInputType, setSelectedInputType] = useState("logo");
  const [isFillingAI, setIsFillingAI] = useState(false);

  const fillCampaignSample = async () => {
    setIsFillingAI(true);
    try {
      const { data: funcData, error } = await supabase.functions.invoke("generate-sample-data", {
        body: { type: "campaign", channelOptions: ASSET_TYPE_OPTIONS.map((o) => o.label) },
      });
      if (error) throw error;
      if (funcData?.error) throw new Error(funcData.error);
      const d = funcData.data;
      set({ name: d.name, objective: d.objective, notes: d.notes });
    } catch (err: any) {
      toast.error(err.message || "Failed to generate sample data");
    } finally {
      setIsFillingAI(false);
    }
  };

  const handleAiSuggestions = (items: Array<{ field: string; value: unknown }>) => {
    const patch: Partial<typeof form> = {};
    for (const { field, value } of items) {
      if (field === "name") patch.name = value as string;
      else if (field === "objective") patch.objective = value as string;
      else if (field === "notes") patch.notes = value as string;
    }
    if (Object.keys(patch).length > 0) set(patch);
  };

  const handleSubmit = async () => {
    if (!user) return;
    setSubmitting(true);
    try {
      // Avatar/product files now auto-feed — only team files remain user-selectable.
      const usableTeamSet = new Set(
        teamFiles
          .filter((f: any) => ["complete", "unsupported"].includes(f.extraction_status))
          .map((f: any) => f.id)
      );
      const includedTeam = form.included_team_file_ids.filter((id) => usableTeamSet.has(id));

      const { data: campaign, error } = await supabase.from("campaigns").insert([{
        user_id: user.id, name: form.name.trim(), avatar_id: form.avatar_id, product_id: form.product_id,
        objective: form.objective || null, channel_mix: form.channel_mix, generation_mode: form.generation_mode, notes: form.notes || null,
        included_avatar_file_ids: [],
        included_team_file_ids: includedTeam,
        brand_kit_id: form.brand_kit_id,
        // Pin the exact current imported version; the database sets
        // people_profile_access_status and rejects unauthorized versions.
        people_profile_version_id: form.people_profile_version_id,

      } as any]).select().single();
      if (error) throw error;

      // Upload inputs
      for (const inp of form.inputFiles) {
        const path = `${user.id}/${campaign.id}/${Date.now()}_${inp.file.name}`;
        const { error: upErr } = await supabase.storage.from("campaign-inputs").upload(path, inp.file);
        if (upErr) { console.error(upErr); continue; }
        await supabase.from("campaign_inputs").insert([{
          campaign_id: campaign.id, user_id: user.id, input_type: inp.type,
          file_name: inp.file.name, file_path: path, mime_type: inp.file.type, size_bytes: inp.file.size,
        }]);
      }

      // Activity log
      await supabase.from("activity_logs").insert([{
        actor_user_id: user.id, entity_type: "campaign", entity_id: campaign.id, action: "created",
      }]);

      toast.success("Campaign created!");
      onComplete(campaign.id);
    } catch (err: any) {
      const msg: string = err?.message ?? "Failed to create campaign";
      if (msg.toLowerCase().includes("campaign limit reached")) {
        toast.error(msg);
      } else {
        toast.error(msg);
      }
    } finally {
      setSubmitting(false);
    }
  };

  const selectedAvatar = avatars.find((a) => a.id === form.avatar_id);
  const selectedProduct = products.find((p) => p.id === form.product_id);

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[1fr_380px] gap-4 min-h-[600px]">
      {/* Left: Wizard */}
      <div className="space-y-6 min-w-0">
      {/* Progress */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2">
        {STEPS.map((s, i) => (
          <div key={s} className="flex items-center gap-1">
            <button onClick={() => i < step && setStep(i)} className={`text-xs px-2.5 py-1 rounded-full font-medium transition-colors ${i === step ? "bg-primary text-primary-foreground" : i < step ? "bg-primary/20 text-primary cursor-pointer" : "bg-muted text-muted-foreground"}`}>
              {i < step ? <Check className="h-3 w-3 inline" /> : null} {s}
            </button>
            {i < STEPS.length - 1 && <div className="w-4 h-px bg-border shrink-0" />}
          </div>
        ))}
      </div>

      {/* Step 0: Avatar */}
      {step === 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Users className="h-4 w-4 text-primary" /> Select Target Avatar</h3>
          {avatars.length === 0 ? (
            <p className="text-sm text-muted-foreground">No avatars yet. Create one first from the Avatars page.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto">
              {avatars.map((a) => (
                <button key={a.id} onClick={() => set({ avatar_id: a.id })} className={`text-left rounded-lg border p-3 transition-all ${form.avatar_id === a.id ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                  <p className="text-sm font-medium text-foreground">{a.name}</p>
                  {a.industry && <p className="text-xs text-muted-foreground">{a.industry}</p>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 1: Content Voice (optional) */}
      {step === 1 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
            <Mic className="h-4 w-4 text-primary" /> Content Voice <span className="text-muted-foreground font-normal">(optional)</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Choose a People Profile to guide how this campaign is written. This supplements the target
            Avatar and does not synthesize audio.
          </p>
          {!activeTeamId ? (
            <p className="text-sm text-muted-foreground">
              Switch to a team workspace to use People Profiles. You can continue without one.
            </p>
          ) : voiceLoading ? (
            <p className="text-sm text-muted-foreground">Loading profiles…</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto">
              <button
                onClick={() => set({ people_profile_version_id: null })}
                className={`text-left rounded-lg border p-3 transition-all ${form.people_profile_version_id === null ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}
              >
                <p className="text-sm font-medium text-foreground">No People Profile</p>
                <p className="text-xs text-muted-foreground">Write using the Avatar and Brand Kit only.</p>
              </button>
              {voiceProfiles.map((p) => (
                <button
                  key={p.id}
                  onClick={() => set({ people_profile_version_id: p.current_version_id })}
                  className={`text-left rounded-lg border p-3 transition-all ${form.people_profile_version_id === p.current_version_id ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}
                >
                  <p className="text-sm font-medium text-foreground">{p.display_name}</p>
                  <p className="text-xs text-muted-foreground">Version v{p.current_version}</p>
                </button>
              ))}
            </div>
          )}
          {activeTeamId && !voiceLoading && voiceProfiles.length === 0 && (
            <p className="text-xs text-muted-foreground italic">
              No Ready People Profiles are available for this team yet.
            </p>
          )}
        </div>
      )}

      {/* Step 2: Product */}
      {step === 2 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Package className="h-4 w-4 text-info" /> Select Product</h3>
          {products.length === 0 ? (
            <p className="text-sm text-muted-foreground">No products yet. Create one first from the Products page.</p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[300px] overflow-y-auto">
              {products.map((p) => (
                <button key={p.id} onClick={() => set({ product_id: p.id })} className={`text-left rounded-lg border p-3 transition-all ${form.product_id === p.id ? "border-info bg-info/10" : "border-border hover:border-info/30"}`}>
                  <p className="text-sm font-medium text-foreground">{p.name}</p>
                  {p.category && <p className="text-xs text-muted-foreground">{p.category}</p>}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 3: Details */}
      {step === 3 && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Megaphone className="h-4 w-4 text-primary" /> Campaign Details</h3>
            <Button type="button" variant="outline" size="sm" onClick={fillCampaignSample} disabled={isFillingAI} className="border-border gap-1.5 text-xs">
              {isFillingAI ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />} {isFillingAI ? "Generating..." : "AI Fill Sample"}
            </Button>
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Campaign Name *</Label>
            <Input value={form.name} onChange={(e) => set({ name: e.target.value })} placeholder="e.g. Q1 Lead Gen Blitz" className="bg-card border-border" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Objective</Label>
            <Textarea value={form.objective} onChange={(e) => set({ objective: e.target.value })} placeholder="What's the goal of this campaign?" className="bg-card border-border min-h-[80px] resize-y" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground">Notes</Label>
            <Textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} placeholder="Internal notes..." className="bg-card border-border min-h-[60px] resize-y" />
          </div>
          <div className="space-y-2">
            <Label className="text-sm text-foreground flex items-center gap-2"><Palette className="h-3.5 w-3.5 text-primary" /> Brand Kit</Label>
            <select
              value={form.brand_kit_id ?? ""}
              onChange={(e) => set({ brand_kit_id: e.target.value || null })}
              className="w-full bg-card border border-border rounded-md text-sm text-foreground px-2 py-2"
            >
              <option value="">None</option>
              {brandKits.map((k: any) => (
                <option key={k.id} value={k.id}>{k.name}{k.is_default ? " (default)" : ""}</option>
              ))}
            </select>
            <p className="text-[11px] text-muted-foreground">Brand kit voice, palette, and banned words will guide all generated assets.</p>
          </div>
        </div>
      )}


      {/* Step 4: Asset Types */}
      {step === 4 && (
        <div className="space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Asset Types *</h3>
            <p className="text-xs text-muted-foreground mt-1">Select which assets you want generated for this campaign.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {ASSET_TYPE_OPTIONS.map((opt) => (
              <label key={opt.value} className={`flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer transition-all ${form.channel_mix.includes(opt.value) ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                <Checkbox checked={form.channel_mix.includes(opt.value)} onCheckedChange={() => toggleChannel(opt.value)} />
                <span className="text-xs font-medium text-foreground">{opt.label}</span>
              </label>
            ))}
          </div>

          <div>
            <h3 className="text-sm font-semibold text-foreground">General Assets <span className="text-muted-foreground font-normal">(optional)</span></h3>
            <p className="text-xs text-muted-foreground mt-1">Foundational assets like briefs, metadata, and variations.</p>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {GENERAL_ASSET_OPTIONS.map((opt) => (
              <label key={opt.value} className={`flex items-center gap-2 rounded-lg border p-2.5 cursor-pointer transition-all ${form.channel_mix.includes(opt.value) ? "border-primary bg-primary/10" : "border-border hover:border-primary/30"}`}>
                <Checkbox checked={form.channel_mix.includes(opt.value)} onCheckedChange={() => toggleChannel(opt.value)} />
                <span className="text-xs font-medium text-foreground">{opt.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {/* Step 5: Inputs */}
      {step === 5 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground flex items-center gap-2"><Upload className="h-4 w-4 text-primary" /> Optional Inputs</h3>
          <p className="text-xs text-muted-foreground">Upload logos, product images, brand guidelines, or reference creatives.</p>
          <div className="flex gap-2">
            <select value={selectedInputType} onChange={(e) => setSelectedInputType(e.target.value)} className="bg-card border border-border rounded-md text-xs text-foreground px-2 py-1.5">
              {INPUT_TYPES.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <Button type="button" variant="outline" size="sm" className="border-border gap-1.5" onClick={() => fileRef.current?.click()}>
              <Upload className="h-3.5 w-3.5" /> Choose File
            </Button>
            <input ref={fileRef} type="file" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) addFile(f, selectedInputType); e.target.value = ""; }} />
          </div>
          {form.inputFiles.length > 0 && (
            <div className="space-y-1.5">
              {form.inputFiles.map((inp, i) => (
                <div key={i} className="flex items-center justify-between rounded-lg border border-border p-2 text-xs">
                  <div className="min-w-0 flex-1">
                    <p className="text-foreground truncate">{inp.file.name}</p>
                    <p className="text-muted-foreground">{INPUT_TYPES.find((t) => t.value === inp.type)?.label}</p>
                  </div>
                  <Button type="button" variant="ghost" size="icon" className="h-6 w-6 shrink-0" onClick={() => removeFile(i)}>
                    <X className="h-3 w-3" />
                  </Button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Step 6: Context Files */}
      {step === 6 && (
        <div className="space-y-5">
          <div>
            <h3 className="text-sm font-semibold text-foreground">Context Files</h3>
            <p className="text-xs text-muted-foreground mt-1">
              All files uploaded to the selected avatar and product are automatically used as AI context.
              Pick which team-wide files to include below.
            </p>
          </div>

          {activeTeamId ? (
            <FileToggleSection
              title="Team context files"
              emptyText="No team files uploaded."
              files={teamFiles as any[]}
              selectedIds={form.included_team_file_ids}
              onToggle={(id) => set({
                included_team_file_ids: form.included_team_file_ids.includes(id)
                  ? form.included_team_file_ids.filter((x) => x !== id)
                  : [...form.included_team_file_ids, id],
              })}
            />
          ) : (
            <p className="text-xs text-muted-foreground italic">You're not in a team, so no team files are available.</p>
          )}
        </div>
      )}

      {/* Step 7: Review */}
      {step === 7 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-foreground">Review Campaign</h3>
          <div className="glass-panel rounded-xl p-4 space-y-3 text-sm">
            <Row label="Name" value={form.name} />
            <Row label="Target Avatar" value={selectedAvatar?.name ?? "—"} />
            <Row label="Content Voice" value={selectedVoice ? `${selectedVoice.display_name} (v${selectedVoice.current_version})` : "No People Profile"} />
            <Row label="Product" value={selectedProduct?.name ?? "—"} />
            <Row label="Objective" value={form.objective || "—"} wrap />
            <Row label="Asset Types" value={form.channel_mix.map((v) => {
              const found = [...ASSET_TYPE_OPTIONS, ...GENERAL_ASSET_OPTIONS].find((o) => o.value === v);
              return found?.label ?? v;
            }).join(", ")} wrap />
            <Row label="Inputs" value={form.inputFiles.length > 0 ? `${form.inputFiles.length} file(s)` : "None"} />
            <Row label="Avatar/Product Files" value="All extracted files used automatically" wrap />
            <Row label="Team Files" value={`${form.included_team_file_ids.length} selected`} />
            <Row label="Notes" value={form.notes || "—"} wrap />
          </div>
        </div>
      )}

      {/* Navigation */}
      <div className="flex items-center justify-between pt-2">
        <Button type="button" variant="outline" className="border-border gap-1.5" onClick={step === 0 ? onCancel : () => setStep(step - 1)}>
          <ArrowLeft className="h-4 w-4" /> {step === 0 ? "Cancel" : "Back"}
        </Button>
        {step < STEPS.length - 1 ? (
          <Button type="button" disabled={!canNext()} onClick={() => {
            if (step === 5) seedDefaultsForStep5();
            setStep(step + 1);
          }} className="gradient-primary text-primary-foreground gap-1.5">
            Next <ArrowRight className="h-4 w-4" />
          </Button>
        ) : (
          <Button type="button" disabled={submitting} onClick={handleSubmit} className="gradient-primary text-primary-foreground gap-1.5">
            {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Create Campaign
          </Button>
        )}
      </div>
      </div>
      {/* Right: AI Guide */}
      <div className="hidden lg:flex lg:flex-col min-h-0 max-h-[700px]">
        <AiFormGuide formType="campaign" onApplySuggestions={handleAiSuggestions} currentValues={{ name: form.name, objective: form.objective, notes: form.notes }} />
      </div>
    </div>
  );
}

function Row({ label, value, wrap }: { label: string; value: string; wrap?: boolean }) {
  return (
    <div className={wrap ? "flex flex-col gap-1" : "flex justify-between gap-4"}>
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className={`text-foreground ${wrap ? "break-words whitespace-pre-wrap" : "text-right truncate"}`}>{value}</span>
    </div>
  );
}

function formatBytes(n: number): string {
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_LABEL: Record<string, string> = {
  pending: "Extracting…",
  complete: "Ready",
  unsupported: "Descriptor only",
  failed: "Extraction failed",
};

function FileToggleSection({
  title, emptyText, files, selectedIds, onToggle,
}: {
  title: string;
  emptyText: string;
  files: Array<{ id: string; file_name: string; mime_type: string | null; size_bytes: number; extraction_status: string }>;
  selectedIds: string[];
  onToggle: (id: string) => void;
}) {
  return (
    <div className="space-y-2">
      <h4 className="text-xs font-semibold text-foreground uppercase tracking-wide">{title}</h4>
      {files.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">{emptyText}</p>
      ) : (
        <div className="space-y-1.5">
          {files.map((f) => {
            const usable = ["complete", "unsupported"].includes(f.extraction_status);
            const checked = selectedIds.includes(f.id);
            return (
              <label
                key={f.id}
                className={`flex items-start gap-2 rounded-lg border p-2.5 transition-colors ${
                  usable ? "cursor-pointer border-border hover:border-primary/30" : "border-border/50 opacity-60 cursor-not-allowed"
                } ${checked && usable ? "border-primary bg-primary/10" : ""}`}
              >
                <Checkbox
                  checked={checked}
                  disabled={!usable}
                  onCheckedChange={() => usable && onToggle(f.id)}
                  className="mt-0.5 shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-medium text-foreground break-words">{f.file_name}</p>
                  <p className="text-[11px] text-muted-foreground mt-0.5">
                    {f.mime_type || "unknown"} · {formatBytes(f.size_bytes)} · {STATUS_LABEL[f.extraction_status] ?? f.extraction_status}
                  </p>
                </div>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
