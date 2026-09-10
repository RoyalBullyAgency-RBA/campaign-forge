import { useEffect, useRef, useState, useCallback } from "react";
import * as fabric from "fabric";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Loader2,
  Type,
  ImagePlus,
  Square,
  Trash2,
  Undo2,
  Save,
  Bold,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

const DEFAULT_FONTS = [
  "Inter",
  "Arial",
  "Helvetica",
  "Georgia",
  "Times New Roman",
  "Courier New",
  "Impact",
];

const DEFAULT_PALETTE = [
  "#ffffff",
  "#000000",
  "#0ea5e9",
  "#22d3ee",
  "#a855f7",
  "#ef4444",
  "#f59e0b",
  "#10b981",
];

type BrandKit = {
  logo_url: string | null;
  fonts: string[];
  palette: string[];
};

export interface ImageOverlayEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  baseImage: {
    id: string;
    campaign_id: string;
    campaign_asset_id: string | null;
    file_path: string | null;
    public_url: string | null;
  };
  ownerId: string;
  campaignAssetId: string;
}

export function ImageOverlayEditor({
  open,
  onOpenChange,
  baseImage,
  ownerId,
  campaignAssetId,
}: ImageOverlayEditorProps) {
  const canvasElRef = useRef<HTMLCanvasElement | null>(null);
  const canvasRef = useRef<fabric.Canvas | null>(null);
  const baseDimsRef = useRef<{ w: number; h: number }>({ w: 1024, h: 1024 });
  const displayScaleRef = useRef<number>(1);
  const logoInputRef = useRef<HTMLInputElement | null>(null);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [brandKit, setBrandKit] = useState<BrandKit>({
    logo_url: null,
    fonts: DEFAULT_FONTS,
    palette: DEFAULT_PALETTE,
  });
  const [, forceTick] = useState(0);
  const rerender = useCallback(() => forceTick((n) => n + 1), []);

  // Toolbar state for the active text object
  const [activeText, setActiveText] = useState<fabric.Textbox | null>(null);
  const qc = useQueryClient();

  // Load brand kit (best-effort)
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    (async () => {
      try {
        const { data, error } = await supabase
          .from("brand_kits" as never)
          .select("*")
          .eq("campaign_id", baseImage.campaign_id)
          .maybeSingle();
        if (cancelled) return;
        if (!error && data) {
          const row = data as any;
          setBrandKit({
            logo_url: row.logo_url ?? null,
            fonts:
              Array.isArray(row.fonts) && row.fonts.length > 0
                ? (row.fonts as string[])
                : DEFAULT_FONTS,
            palette:
              Array.isArray(row.palette) && row.palette.length > 0
                ? (row.palette as string[])
                : DEFAULT_PALETTE,
          });
        }
      } catch {
        // table likely doesn't exist; ignore and use defaults
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, baseImage.campaign_id]);

  // Mount canvas + load base image when modal opens
  useEffect(() => {
    if (!open || !canvasElRef.current) return;
    let disposed = false;

    const init = async () => {
      setLoading(true);
      try {
        // Get a signed URL with CORS-safe access
        let url = baseImage.public_url;
        if (baseImage.file_path) {
          const { data } = await supabase.storage
            .from("campaign-assets")
            .createSignedUrl(baseImage.file_path, 3600);
          if (data?.signedUrl) url = data.signedUrl;
        }
        if (!url) throw new Error("No image URL available");

        const img = await fabric.FabricImage.fromURL(url, {
          crossOrigin: "anonymous",
        });
        if (disposed) return;
        const w = img.width ?? 1024;
        const h = img.height ?? 1024;
        baseDimsRef.current = { w, h };

        // Scale to fit a reasonable display width
        const maxDisplay = 720;
        const scale = Math.min(1, maxDisplay / w);
        displayScaleRef.current = scale;

        const canvas = new fabric.Canvas(canvasElRef.current!, {
          width: w * scale,
          height: h * scale,
          backgroundColor: "#000",
          preserveObjectStacking: true,
        });
        canvasRef.current = canvas;

        img.scale(scale);
        img.set({ selectable: false, evented: false });
        canvas.backgroundImage = img;
        canvas.requestRenderAll();

        canvas.on("selection:created", (e) => {
          const obj = e.selected?.[0];
          setActiveText(obj instanceof fabric.Textbox ? obj : null);
        });
        canvas.on("selection:updated", (e) => {
          const obj = e.selected?.[0];
          setActiveText(obj instanceof fabric.Textbox ? obj : null);
        });
        canvas.on("selection:cleared", () => setActiveText(null));
      } catch (err: any) {
        toast.error(err?.message ?? "Failed to load image");
      } finally {
        if (!disposed) setLoading(false);
      }
    };

    void init();

    return () => {
      disposed = true;
      if (canvasRef.current) {
        canvasRef.current.dispose();
        canvasRef.current = null;
      }
      setActiveText(null);
    };
  }, [open, baseImage.file_path, baseImage.public_url]);

  // Auto-add brand kit logo once both kit + canvas are ready (best-effort)
  const addedKitLogoRef = useRef(false);
  useEffect(() => {
    if (!open) {
      addedKitLogoRef.current = false;
      return;
    }
    const canvas = canvasRef.current;
    if (!canvas || addedKitLogoRef.current || !brandKit.logo_url) return;
    addedKitLogoRef.current = true;
    void addLogoFromUrl(brandKit.logo_url);
  }, [open, brandKit.logo_url, loading]);

  const addLogoFromUrl = async (url: string) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    try {
      const img = await fabric.FabricImage.fromURL(url, {
        crossOrigin: "anonymous",
      });
      const targetW = canvas.getWidth() * 0.25;
      const scale = targetW / (img.width ?? targetW);
      img.scale(scale);
      img.set({
        left: 20,
        top: 20,
        cornerColor: "#0ea5e9",
        borderColor: "#0ea5e9",
      });
      canvas.add(img);
      canvas.setActiveObject(img);
      canvas.requestRenderAll();
    } catch {
      toast.error("Could not load logo (CORS or invalid file)");
    }
  };

  const handleAddText = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const text = new fabric.Textbox("Your headline", {
      left: canvas.getWidth() * 0.1,
      top: canvas.getHeight() * 0.6,
      width: canvas.getWidth() * 0.8,
      fontSize: Math.round(canvas.getHeight() * 0.06),
      fill: brandKit.palette[0] ?? "#ffffff",
      fontFamily: brandKit.fonts[0] ?? "Inter",
      fontWeight: "bold",
      textAlign: "left",
      cornerColor: "#0ea5e9",
      borderColor: "#0ea5e9",
    });
    canvas.add(text);
    canvas.setActiveObject(text);
    setActiveText(text);
    canvas.requestRenderAll();
  };

  const handleAddBar = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = new fabric.Rect({
      left: 0,
      top: canvas.getHeight() * 0.7,
      width: canvas.getWidth(),
      height: canvas.getHeight() * 0.15,
      fill: brandKit.palette[2] ?? "#0ea5e9",
      opacity: 0.85,
      cornerColor: "#0ea5e9",
      borderColor: "#0ea5e9",
    });
    canvas.add(rect);
    // Keep bar behind text but above background
    canvas.sendObjectToBack(rect);
    canvas.requestRenderAll();
  };

  const handleLogoFile = (file: File) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        void addLogoFromUrl(reader.result);
      }
    };
    reader.readAsDataURL(file);
  };

  const handleDelete = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const active = canvas.getActiveObjects();
    active.forEach((o) => canvas.remove(o));
    canvas.discardActiveObject();
    canvas.requestRenderAll();
    setActiveText(null);
  };

  const handleUndo = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const objs = canvas.getObjects();
    const last = objs[objs.length - 1];
    if (last) {
      canvas.remove(last);
      canvas.requestRenderAll();
    }
  };

  const applyTextProp = (patch: Partial<fabric.Textbox>) => {
    const canvas = canvasRef.current;
    if (!canvas || !activeText) return;
    activeText.set(patch as any);
    canvas.requestRenderAll();
    rerender();
  };

  const handleSave = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSaving(true);
    try {
      // Export at native resolution
      const multiplier = 1 / displayScaleRef.current;
      const dataUrl = canvas.toDataURL({
        format: "png",
        multiplier,
        quality: 1,
      });
      const blob = await (await fetch(dataUrl)).blob();

      // Determine next variation_index
      const { data: existing } = await supabase
        .from("campaign_asset_images")
        .select("variation_index")
        .eq("campaign_asset_id", campaignAssetId)
        .order("variation_index", { ascending: false })
        .limit(1);
      const nextIndex =
        existing && existing.length > 0 ? (existing[0].variation_index ?? -1) + 1 : 0;

      const ts = Date.now();
      const path = `${ownerId}/campaigns/${baseImage.campaign_id}/assets/${campaignAssetId}/branded_v${nextIndex}_${ts}.png`;

      const { error: uploadError } = await supabase.storage
        .from("campaign-assets")
        .upload(path, blob, { contentType: "image/png", upsert: false });
      if (uploadError) throw uploadError;

      const { error: insertError } = await supabase
        .from("campaign_asset_images")
        .insert([
          {
            campaign_id: baseImage.campaign_id,
            campaign_asset_id: campaignAssetId,
            variation_index: nextIndex,
            prompt: "Branded overlay (manual edit)",
            file_path: path,
            public_url: null,
            status: "completed",
          },
        ]);
      if (insertError) throw insertError;

      toast.success("Branded image saved as new variation");
      qc.invalidateQueries({ queryKey: ["asset-images", campaignAssetId] });
      qc.invalidateQueries({ queryKey: ["campaign-images-library", baseImage.campaign_id] });
      qc.invalidateQueries({ queryKey: ["campaign-assets", baseImage.campaign_id] });
      qc.invalidateQueries({ queryKey: ["campaign", baseImage.campaign_id] });
      onOpenChange(false);
    } catch (err: any) {
      toast.error(err?.message ?? "Failed to save branded image");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-5xl bg-background/95 backdrop-blur border-border">
        <DialogHeader>
          <DialogTitle className="text-foreground">Brand & Edit Image</DialogTitle>
        </DialogHeader>

        <div className="grid grid-cols-1 lg:grid-cols-[1fr_280px] gap-4">
          {/* Canvas */}
          <div className="glass-panel rounded-xl p-3 flex items-center justify-center min-h-[420px] overflow-auto">
            {loading && (
              <div className="absolute flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading image…
              </div>
            )}
            <canvas ref={canvasElRef} className={cn(loading && "opacity-30")} />
          </div>

          {/* Toolbar */}
          <div className="space-y-3">
            <div className="glass-panel rounded-xl p-3 space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Elements
              </p>
              <div className="grid grid-cols-2 gap-2">
                <Button size="sm" variant="outline" onClick={handleAddText} className="gap-1.5">
                  <Type className="h-3.5 w-3.5" /> Text
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => logoInputRef.current?.click()}
                  className="gap-1.5"
                >
                  <ImagePlus className="h-3.5 w-3.5" /> Logo
                </Button>
                <Button size="sm" variant="outline" onClick={handleAddBar} className="gap-1.5">
                  <Square className="h-3.5 w-3.5" /> Bar
                </Button>
                <Button size="sm" variant="outline" onClick={handleUndo} className="gap-1.5">
                  <Undo2 className="h-3.5 w-3.5" /> Undo
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={handleDelete}
                  className="gap-1.5 col-span-2 text-destructive border-destructive/50 hover:bg-destructive/10"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Delete selected
                </Button>
              </div>
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg,image/svg+xml"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleLogoFile(f);
                  e.target.value = "";
                }}
              />
            </div>

            <div className="glass-panel rounded-xl p-3 space-y-2">
              <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                Brand colors
              </p>
              <div className="flex flex-wrap gap-1.5">
                {brandKit.palette.map((c) => (
                  <button
                    key={c}
                    type="button"
                    title={c}
                    onClick={() => {
                      const canvas = canvasRef.current;
                      const obj = canvas?.getActiveObject();
                      if (!obj || !canvas) return;
                      if (obj instanceof fabric.Textbox) {
                        obj.set({ fill: c });
                      } else if (obj instanceof fabric.Rect) {
                        obj.set({ fill: c });
                      }
                      canvas.requestRenderAll();
                      rerender();
                    }}
                    className="h-6 w-6 rounded border border-border"
                    style={{ background: c }}
                  />
                ))}
              </div>
            </div>

            {activeText && (
              <div className="glass-panel rounded-xl p-3 space-y-2">
                <p className="text-[11px] uppercase tracking-wider text-muted-foreground">
                  Text
                </p>
                <div className="space-y-2">
                  <div>
                    <Label className="text-xs">Font</Label>
                    <Select
                      value={(activeText.fontFamily as string) ?? brandKit.fonts[0]}
                      onValueChange={(v) => applyTextProp({ fontFamily: v })}
                    >
                      <SelectTrigger className="h-8 text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {brandKit.fonts.map((f) => (
                          <SelectItem key={f} value={f}>
                            {f}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Size</Label>
                    <Input
                      type="number"
                      className="h-8 text-xs"
                      value={Math.round((activeText.fontSize as number) ?? 32)}
                      onChange={(e) =>
                        applyTextProp({ fontSize: Number(e.target.value) || 32 })
                      }
                    />
                  </div>
                  <div>
                    <Label className="text-xs">Color</Label>
                    <Input
                      type="color"
                      className="h-8 p-1"
                      value={
                        typeof activeText.fill === "string" ? activeText.fill : "#ffffff"
                      }
                      onChange={(e) => applyTextProp({ fill: e.target.value })}
                    />
                  </div>
                  <div className="flex gap-1.5">
                    <Button
                      size="sm"
                      variant={activeText.fontWeight === "bold" ? "default" : "outline"}
                      className="h-8 px-2"
                      onClick={() =>
                        applyTextProp({
                          fontWeight:
                            activeText.fontWeight === "bold" ? "normal" : "bold",
                        })
                      }
                    >
                      <Bold className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant={activeText.textAlign === "left" ? "default" : "outline"}
                      className="h-8 px-2"
                      onClick={() => applyTextProp({ textAlign: "left" })}
                    >
                      <AlignLeft className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant={activeText.textAlign === "center" ? "default" : "outline"}
                      className="h-8 px-2"
                      onClick={() => applyTextProp({ textAlign: "center" })}
                    >
                      <AlignCenter className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      size="sm"
                      variant={activeText.textAlign === "right" ? "default" : "outline"}
                      className="h-8 px-2"
                      onClick={() => applyTextProp({ textAlign: "right" })}
                    >
                      <AlignRight className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving || loading}
            className="gradient-primary text-primary-foreground gap-1.5"
          >
            {saving ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Save className="h-3.5 w-3.5" />
            )}
            Save as new variation
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
