import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PageHeader } from "@/components/shared/PageHeader";
import { LoadingState } from "@/components/shared/LoadingState";
import { EmptyState } from "@/components/shared/EmptyState";
import { TagInput } from "@/components/shared/TagInput";
import { Palette, Plus, Pencil, Trash2, Star, Loader2, Upload, X } from "lucide-react";

const brandKitSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(120),
  is_default: z.boolean().default(false),
  tagline: z.string().trim().max(300).optional().default(""),
  voice_tone: z.string().trim().max(2000).optional().default(""),
  heading_font: z.string().trim().max(80).optional().default(""),
  body_font: z.string().trim().max(80).optional().default(""),
});
type BrandKitFormData = z.infer<typeof brandKitSchema>;

interface BrandKitRow {
  id: string;
  owner_id: string;
  name: string;
  is_default: boolean;
  logo_path: string | null;
  colors: string[];
  fonts: { heading?: string; body?: string };
  voice_tone: string | null;
  banned_words: string[];
  tagline: string | null;
  created_at: string;
  updated_at: string;
}

export default function BrandKitPage() {
  const { user } = useAuth();
  const qc = useQueryClient();
  const [editOpen, setEditOpen] = useState(false);
  const [editing, setEditing] = useState<BrandKitRow | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const { data: kits = [], isLoading } = useQuery({
    queryKey: ["brand-kits", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("brand_kits")
        .select("*")
        .eq("owner_id", user!.id)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as BrandKitRow[];
    },
    enabled: !!user,
  });

  const setDefaultMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from("brand_kits")
        .update({ is_default: true })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Default brand kit updated");
      qc.invalidateQueries({ queryKey: ["brand-kits", user?.id] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const deleteMut = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("brand_kits").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Brand kit deleted");
      qc.invalidateQueries({ queryKey: ["brand-kits", user?.id] });
      setDeleteId(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const openCreate = () => {
    setEditing(null);
    setEditOpen(true);
  };
  const openEdit = (k: BrandKitRow) => {
    setEditing(k);
    setEditOpen(true);
  };

  return (
    <div className="p-6 space-y-6">
      <PageHeader
        title="Brand Kit"
        description="Reusable brand profiles that inform AI text and image generation."
      >
        <Button onClick={openCreate} className="gradient-primary text-primary-foreground gap-2">
          <Plus className="h-4 w-4" /> New Brand Kit
        </Button>
      </PageHeader>

      {isLoading ? (
        <LoadingState message="Loading brand kits…" />
      ) : kits.length === 0 ? (
        <EmptyState
          icon={Palette}
          title="No brand kits yet"
          description="Create your first brand kit to inject brand voice, colors, and tone into every campaign."
          actionLabel="Create Brand Kit"
          onAction={openCreate}
        />

      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {kits.map((k) => (
            <BrandKitCard
              key={k.id}
              kit={k}
              onEdit={() => { openEdit(k); }}
              onDelete={() => { setDeleteId(k.id); }}
              onSetDefault={() => { setDefaultMut.mutate(k.id); }}
              defaulting={setDefaultMut.isPending}
            />
          ))}
        </div>
      )}

      <BrandKitEditDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        kit={editing}
        userId={user?.id ?? ""}
      />

      <AlertDialog open={!!deleteId} onOpenChange={(o) => { if (!o) setDeleteId(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete brand kit?</AlertDialogTitle>
            <AlertDialogDescription>
              This will detach the kit from any campaigns using it. Generated assets are not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => { if (deleteId) deleteMut.mutate(deleteId); }}
            >
              {deleteMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function BrandKitCard({
  kit, onEdit, onDelete, onSetDefault, defaulting,
}: {
  kit: BrandKitRow;
  onEdit: () => void;
  onDelete: () => void;
  onSetDefault: () => void;
  defaulting: boolean;
}) {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    if (!kit.logo_path) { setLogoUrl(null); return; }
    supabase.storage.from("brand-assets").createSignedUrl(kit.logo_path, 300).then(({ data }) => {
      if (active) setLogoUrl(data?.signedUrl ?? null);
    });
    return () => { active = false; };
  }, [kit.logo_path]);

  const palette = Array.isArray(kit.colors) ? kit.colors : [];

  return (
    <div className="glass-panel rounded-xl p-4 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground truncate">{kit.name}</h3>
            {kit.is_default && (
              <span className="inline-flex items-center gap-1 text-[10px] font-medium uppercase tracking-wider text-primary bg-primary/10 px-1.5 py-0.5 rounded">
                <Star className="h-2.5 w-2.5 fill-primary" /> Default
              </span>
            )}
          </div>
          {kit.tagline && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{kit.tagline}</p>}
        </div>
        {logoUrl && (
          <img src={logoUrl} alt="" className="h-10 w-10 rounded bg-background/40 object-contain shrink-0" />
        )}
      </div>

      {palette.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {palette.slice(0, 8).map((c, i) => (
            <span key={i} className="h-5 w-5 rounded border border-border/50" style={{ backgroundColor: c }} title={c} />
          ))}
        </div>
      )}

      {kit.voice_tone && (
        <p className="text-xs text-muted-foreground line-clamp-2">
          <span className="text-foreground/80 font-medium">Voice:</span> {kit.voice_tone}
        </p>
      )}

      <div className="flex items-center gap-2 pt-1 mt-auto">
        <Button variant="outline" size="sm" className="border-border gap-1.5 text-xs" onClick={onEdit}>
          <Pencil className="h-3 w-3" /> Edit
        </Button>
        {!kit.is_default && (
          <Button variant="outline" size="sm" className="border-border gap-1.5 text-xs" onClick={onSetDefault} disabled={defaulting}>
            <Star className="h-3 w-3" /> Set default
          </Button>
        )}
        <Button variant="ghost" size="sm" className="text-destructive hover:text-destructive ml-auto gap-1.5 text-xs" onClick={onDelete}>
          <Trash2 className="h-3 w-3" /> Delete
        </Button>
      </div>
    </div>
  );
}

function BrandKitEditDialog({
  open, onOpenChange, kit, userId,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  kit: BrandKitRow | null;
  userId: string;
}) {
  const qc = useQueryClient();
  const isEdit = !!kit;

  const [colors, setColors] = useState<string[]>([]);
  const [newColor, setNewColor] = useState("#0ea5e9");
  const [bannedWords, setBannedWords] = useState<string[]>([]);
  const [logoPath, setLogoPath] = useState<string | null>(null);
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const [isDefault, setIsDefault] = useState(false);

  const { register, handleSubmit, reset, formState: { errors } } = useForm<BrandKitFormData>({
    resolver: zodResolver(brandKitSchema),
    defaultValues: { name: "", is_default: false, tagline: "", voice_tone: "", heading_font: "", body_font: "" },
  });

  useEffect(() => {
    if (!open) return;
    if (kit) {
      reset({
        name: kit.name,
        is_default: kit.is_default,
        tagline: kit.tagline ?? "",
        voice_tone: kit.voice_tone ?? "",
        heading_font: kit.fonts?.heading ?? "",
        body_font: kit.fonts?.body ?? "",
      });
      setColors(Array.isArray(kit.colors) ? kit.colors : []);
      setBannedWords(Array.isArray(kit.banned_words) ? kit.banned_words : []);
      setLogoPath(kit.logo_path);
      setIsDefault(kit.is_default);
      setLogoFile(null);
      if (kit.logo_path) {
        supabase.storage.from("brand-assets").createSignedUrl(kit.logo_path, 300).then(({ data }) => {
          setLogoPreview(data?.signedUrl ?? null);
        });
      } else {
        setLogoPreview(null);
      }
    } else {
      reset({ name: "", is_default: false, tagline: "", voice_tone: "", heading_font: "", body_font: "" });
      setColors([]);
      setBannedWords([]);
      setLogoPath(null);
      setLogoFile(null);
      setLogoPreview(null);
      setIsDefault(false);
    }
  }, [open, kit, reset]);

  const onLogoChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    if (!f.type.startsWith("image/")) {
      toast.error("Logo must be an image");
      return;
    }
    if (f.size > 5 * 1024 * 1024) {
      toast.error("Logo must be under 5 MB");
      return;
    }
    setLogoFile(f);
    setLogoPreview(URL.createObjectURL(f));
  };

  const addColor = () => {
    const hex = newColor.trim();
    if (!/^#[0-9A-Fa-f]{6}$/.test(hex)) {
      toast.error("Color must be a valid #RRGGBB hex");
      return;
    }
    if (colors.includes(hex.toLowerCase())) return;
    setColors([...colors, hex.toLowerCase()]);
  };
  const removeColor = (i: number) => { setColors(colors.filter((_, idx) => idx !== i)); };

  const saveMut = useMutation({
    mutationFn: async (data: BrandKitFormData) => {
      let newLogoPath = logoPath;
      if (logoFile) {
        const ext = logoFile.name.split(".").pop() || "png";
        const path = `${userId}/${String(Date.now())}_${Math.random().toString(36).slice(2, 8)}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("brand-assets")
          .upload(path, logoFile, { upsert: false, contentType: logoFile.type });
        if (upErr) throw upErr;
        newLogoPath = path;
      }
      const payload = {
        owner_id: userId,
        name: data.name,
        is_default: isDefault,
        tagline: data.tagline || null,
        voice_tone: data.voice_tone || null,
        logo_path: newLogoPath,
        colors: colors,
        fonts: {
          heading: data.heading_font || "Inter",
          body: data.body_font || "Inter",
        },
        banned_words: bannedWords,
      };
      if (isEdit && kit) {
        const { error } = await supabase.from("brand_kits").update(payload).eq("id", kit.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("brand_kits").insert([payload]);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast.success(isEdit ? "Brand kit updated" : "Brand kit created");
      qc.invalidateQueries({ queryKey: ["brand-kits", userId] });
      onOpenChange(false);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const onSubmit = (data: BrandKitFormData) => { saveMut.mutate(data); };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Brand Kit" : "Create Brand Kit"}</DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-sm">Name *</Label>
              <Input {...register("name")} className="bg-card border-border" placeholder="Acme Co." />
              {errors.name && <p className="text-xs text-destructive">{errors.name.message}</p>}
            </div>
            <div className="space-y-2">
              <Label className="text-sm">Tagline</Label>
              <Input {...register("tagline")} className="bg-card border-border" placeholder="Built for makers." />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Logo</Label>
            <div className="flex items-center gap-3">
              {logoPreview ? (
                <img src={logoPreview} alt="" className="h-16 w-16 rounded bg-background/40 object-contain border border-border" />
              ) : (
                <div className="h-16 w-16 rounded border border-dashed border-border flex items-center justify-center text-muted-foreground">
                  <Palette className="h-5 w-5" />
                </div>
              )}
              <label className="cursor-pointer">
                <input type="file" accept="image/*" className="hidden" onChange={onLogoChange} />
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs rounded-md border border-border bg-card hover:bg-card/80 text-foreground">
                  <Upload className="h-3 w-3" /> {logoPreview ? "Replace" : "Upload"}
                </span>
              </label>
              {logoPath && !logoFile && (
                <Button type="button" variant="ghost" size="sm" className="text-destructive" onClick={() => { setLogoPath(null); setLogoPreview(null); }}>
                  Remove
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Color Palette</Label>
            <div className="flex flex-wrap gap-1.5">
              {colors.map((c, i) => (
                <div key={i} className="flex items-center gap-1 bg-card border border-border rounded-md pl-1 pr-1.5 py-1 text-xs">
                  <span className="h-4 w-4 rounded border border-border/50" style={{ backgroundColor: c }} />
                  <span className="font-mono">{c}</span>
                  <button type="button" onClick={() => { removeColor(i); }} className="text-muted-foreground hover:text-destructive">
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <input
                type="color"
                value={newColor}
                onChange={(e) => { setNewColor(e.target.value); }}
                className="h-8 w-12 bg-transparent border border-border rounded cursor-pointer"
              />
              <Input
                value={newColor}
                onChange={(e) => { setNewColor(e.target.value); }}
                className="bg-card border-border h-8 w-28 font-mono text-xs"
                placeholder="#0ea5e9"
              />
              <Button type="button" variant="outline" size="sm" className="border-border" onClick={addColor}>
                Add color
              </Button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label className="text-sm">Heading Font</Label>
              <Input {...register("heading_font")} className="bg-card border-border" placeholder="Inter" />
            </div>
            <div className="space-y-2">
              <Label className="text-sm">Body Font</Label>
              <Input {...register("body_font")} className="bg-card border-border" placeholder="Inter" />
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Voice & Tone</Label>
            <Textarea
              {...register("voice_tone")}
              className="bg-card border-border min-h-[80px] resize-y"
              placeholder="e.g. Confident, warm, never corporate. Speak directly to small business owners."
            />
          </div>

          <div className="space-y-2">
            <Label className="text-sm">Banned Words / Phrases</Label>
            <TagInput
              value={bannedWords}
              onChange={setBannedWords}
              placeholder="Type a word and press Enter…"
            />
            <p className="text-[11px] text-muted-foreground">The AI will avoid these in generated copy.</p>
          </div>

          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={isDefault}
              onChange={(e) => { setIsDefault(e.target.checked); }}
              className="rounded border-border"
            />
            <span className="text-sm text-foreground">Set as default brand kit</span>
          </label>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => { onOpenChange(false); }} className="border-border">
              Cancel
            </Button>
            <Button type="submit" disabled={saveMut.isPending} className="gradient-primary text-primary-foreground gap-2">
              {saveMut.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
              {isEdit ? "Save" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

