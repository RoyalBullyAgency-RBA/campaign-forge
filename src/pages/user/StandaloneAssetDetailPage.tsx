// Standalone Asset detail — preview, edit, version history, regeneration, delete.

import { useEffect, useMemo, useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  ArrowLeft,
  Copy,
  Download,
  History,
  Loader2,
  Pencil,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { PlatformPreviewPanel } from "@/components/previews/PlatformPreviews";
import { StandaloneAssetImageGrid } from "@/components/assets/StandaloneAssetImageGrid";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import {
  useStandaloneAsset,
  useStandaloneAssetImages,
  useStandaloneAssetMutations,
  useStandaloneAssetVersions,
} from "@/hooks/useStandaloneAssets";
import { APP_NAME } from "@/lib/brand";

function errText(e: unknown, fallback: string) {
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return msg || fallback;
}

export default function StandaloneAssetDetailPage() {
  const { assetId } = useParams<{ assetId: string }>();
  const navigate = useNavigate();

  const { data: asset, isLoading, isError } = useStandaloneAsset(assetId);
  const { data: images = [] } = useStandaloneAssetImages(assetId);
  const { data: versions = [] } = useStandaloneAssetVersions(assetId);
  const { rename, saveEdit, restore, regenerate, retryImages, remove } =
    useStandaloneAssetMutations(assetId);

  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState("");
  const [renaming, setRenaming] = useState(false);
  const [titleDraft, setTitleDraft] = useState("");
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenInstructions, setRegenInstructions] = useState("");
  const [deleteOpen, setDeleteOpen] = useState(false);

  useDocumentMeta({
    title: asset ? `${asset.title} | Assets` : `Asset | ${APP_NAME}`,
    description: "View, edit, regenerate and manage a saved standalone marketing deliverable.",
  });

  // Reset the editor whenever the underlying asset version changes.
  useEffect(() => {
    if (asset) {
      setDraft(JSON.stringify(asset.content ?? {}, null, 2));
      setTitleDraft(asset.title);
    }
  }, [asset?.id, asset?.version_number]);

  const typeLabel = useMemo(
    () => (asset ? ASSET_TYPE_LABELS[asset.asset_type] ?? asset.asset_type.replace(/_/g, " ") : ""),
    [asset],
  );

  const generatingImages = images.some((i) => i.status === "queued" || i.status === "generating");

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-64 w-full" />
      </div>
    );
  }

  if (isError || !asset) {
    return (
      <Card>
        <CardContent className="py-14 text-center space-y-3">
          <p className="font-medium">Asset not found</p>
          <p className="text-sm text-muted-foreground">
            It may have been deleted, or it doesn't belong to your account.
          </p>
          <Button variant="outline" asChild>
            <Link to="/assets">Back to Assets</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const handleSaveEdit = () => {
    let parsed: Record<string, unknown>;
    try {
      const value = JSON.parse(draft);
      if (!value || typeof value !== "object" || Array.isArray(value)) {
        throw new Error("Content must be a JSON object");
      }
      parsed = value as Record<string, unknown>;
    } catch (e) {
      toast.error(errText(e, "That isn't valid JSON — your saved version is unchanged."));
      return;
    }
    saveEdit.mutate(
      { content: parsed, textContent: JSON.stringify(parsed, null, 2) },
      {
        onSuccess: () => {
          setEditing(false);
          toast.success("Saved as a new version");
        },
        onError: (e) => toast.error(errText(e, "Could not save your edit")),
      },
    );
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(asset.text_content ?? JSON.stringify(asset.content, null, 2));
    toast.success("Copied to clipboard");
  };

  const handleDownload = () => {
    const blob = new Blob([asset.text_content ?? JSON.stringify(asset.content, null, 2)], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${asset.title.replace(/[^\w.-]+/g, "-").slice(0, 80)}-v${asset.version_number}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-2 min-w-0">
          <Button variant="ghost" size="sm" className="-ml-2" onClick={() => navigate("/assets")}>
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            Assets
          </Button>
          {renaming ? (
            <div className="flex items-center gap-2">
              <Input
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
                className="max-w-md"
                aria-label="Asset title"
              />
              <Button
                size="sm"
                disabled={rename.isPending || !titleDraft.trim()}
                onClick={() =>
                  rename.mutate(titleDraft, {
                    onSuccess: () => {
                      setRenaming(false);
                      toast.success("Title updated");
                    },
                    onError: (e) => toast.error(errText(e, "Could not rename this asset")),
                  })
                }
              >
                Save
              </Button>
              <Button variant="ghost" size="sm" onClick={() => setRenaming(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            <div className="flex items-center gap-2 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight break-words">{asset.title}</h1>
              <Button
                variant="ghost"
                size="icon"
                className="h-7 w-7"
                aria-label="Rename asset"
                onClick={() => setRenaming(true)}
              >
                <Pencil className="h-3.5 w-3.5" />
              </Button>
            </div>
          )}
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Badge variant="secondary">{typeLabel}</Badge>
            <span>Version {asset.version_number}</span>
            <span aria-hidden>·</span>
            <span>Updated {new Date(asset.updated_at).toLocaleString()}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <Button variant="outline" size="sm" onClick={handleCopy}>
            <Copy className="h-3.5 w-3.5 mr-1.5" />
            Copy
          </Button>
          <Button variant="outline" size="sm" onClick={handleDownload}>
            <Download className="h-3.5 w-3.5 mr-1.5" />
            Download
          </Button>
          <Button
            variant="outline"
            size="sm"
            disabled={regenerate.isPending}
            onClick={() => setRegenOpen(true)}
          >
            {regenerate.isPending ? (
              <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5 mr-1.5" />
            )}
            Regenerate
          </Button>
          <Button variant="destructive" size="sm" onClick={() => setDeleteOpen(true)}>
            <Trash2 className="h-3.5 w-3.5 mr-1.5" />
            Delete
          </Button>
        </div>
      </div>

      <Tabs defaultValue="preview">
        <TabsList>
          <TabsTrigger value="preview">Preview</TabsTrigger>
          <TabsTrigger value="content">Content</TabsTrigger>
          <TabsTrigger value="history">
            <History className="h-3.5 w-3.5 mr-1.5" />
            History ({versions.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="preview" className="space-y-6 pt-4">
          <PlatformPreviewPanel
            textContent={asset.text_content}
            assetType={asset.asset_type}
            content={{ structured: asset.content }}
            images={images.map((i) => ({
              id: i.id,
              variation_index: i.variation_index,
              status: i.status,
              public_url: null,
              prompt: i.prompt,
            })) as never}
          />
          {generatingImages && (
            <p className="text-sm text-muted-foreground flex items-center gap-2">
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              Images are still generating. This page updates automatically.
            </p>
          )}
          <StandaloneAssetImageGrid
            images={images}
            retrying={retryImages.isPending}
            onRetry={(index) =>
              retryImages.mutate(index, {
                onSuccess: () => toast.success("Image generation restarted"),
                onError: (e) => toast.error(errText(e, "Could not retry image generation")),
              })
            }
          />
        </TabsContent>

        <TabsContent value="content" className="pt-4">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle className="text-base">Structured content</CardTitle>
              {editing ? (
                <div className="flex gap-2">
                  <Button size="sm" disabled={saveEdit.isPending} onClick={handleSaveEdit}>
                    {saveEdit.isPending ? (
                      <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5 mr-1.5" />
                    )}
                    Save as new version
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setDraft(JSON.stringify(asset.content ?? {}, null, 2));
                      setEditing(false);
                    }}
                  >
                    <X className="h-3.5 w-3.5 mr-1.5" />
                    Cancel
                  </Button>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
                  <Pencil className="h-3.5 w-3.5 mr-1.5" />
                  Edit
                </Button>
              )}
            </CardHeader>
            <CardContent>
              {editing ? (
                <>
                  <Textarea
                    value={draft}
                    onChange={(e) => setDraft(e.target.value)}
                    className="font-mono text-xs min-h-[420px]"
                    spellCheck={false}
                    aria-label="Asset content"
                  />
                  <p className="mt-2 text-xs text-muted-foreground">
                    Saving keeps the current version in history — nothing is overwritten.
                  </p>
                </>
              ) : (
                <pre className="text-xs whitespace-pre-wrap break-words font-mono text-muted-foreground max-h-[520px] overflow-auto">
                  {JSON.stringify(asset.content ?? {}, null, 2)}
                </pre>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="history" className="pt-4">
          <Card>
            <CardContent className="p-0 divide-y divide-border">
              {versions.length === 0 ? (
                <p className="p-6 text-sm text-muted-foreground">No version history yet.</p>
              ) : (
                versions.map((v) => (
                  <div key={v.id} className="flex items-center justify-between gap-4 p-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium">
                        Version {v.version_number}
                        {v.version_number === asset.version_number && (
                          <Badge variant="secondary" className="ml-2">
                            Current
                          </Badge>
                        )}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {new Date(v.created_at).toLocaleString()}
                      </p>
                    </div>
                    {v.version_number !== asset.version_number && (
                      <Button
                        variant="outline"
                        size="sm"
                        disabled={restore.isPending}
                        onClick={() =>
                          restore.mutate(v.version_number, {
                            onSuccess: () => toast.success(`Restored version ${v.version_number}`),
                            onError: (e) => toast.error(errText(e, "Could not restore that version")),
                          })
                        }
                      >
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                        Restore
                      </Button>
                    )}
                  </div>
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Regenerate */}
      <Dialog open={regenOpen} onOpenChange={setRegenOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Regenerate this asset</DialogTitle>
            <DialogDescription>
              A new version is created. Your current version stays in history, and if generation fails
              nothing changes. Any generated images will be replaced.
            </DialogDescription>
          </DialogHeader>
          <Textarea
            value={regenInstructions}
            onChange={(e) => setRegenInstructions(e.target.value)}
            placeholder="Optional: how should this version be different? (e.g. shorter, more playful, focus on pricing)"
            className="min-h-[110px]"
            aria-label="Regeneration instructions"
          />
          <DialogFooter>
            <Button variant="ghost" onClick={() => setRegenOpen(false)}>
              Cancel
            </Button>
            <Button
              disabled={regenerate.isPending}
              onClick={() =>
                regenerate.mutate(regenInstructions.trim() || undefined, {
                  onSuccess: (res) => {
                    setRegenOpen(false);
                    setRegenInstructions("");
                    toast.success(
                      res?.images_queued
                        ? `Version ${res.version_number} created — images are generating`
                        : `Version ${res?.version_number ?? ""} created`,
                    );
                  },
                  onError: (e) => toast.error(errText(e, "Regeneration failed")),
                })
              }
            >
              {regenerate.isPending && <Loader2 className="h-4 w-4 mr-1.5 animate-spin" />}
              Regenerate
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete */}
      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this asset?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes “{asset.title}”, its version history and its generated images.
              The AI Chat conversation it came from is not affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                remove.mutate(undefined, {
                  onSuccess: () => {
                    toast.success("Asset deleted");
                    navigate("/assets");
                  },
                  onError: (e) => toast.error(errText(e, "Could not delete this asset")),
                })
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
