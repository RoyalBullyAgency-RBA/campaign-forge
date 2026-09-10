import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { FilePreviewDialog } from "@/components/files/FilePreviewDialog";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import {
  ChevronRight,
  Download,
  Folder,
  FolderPlus,
  FolderOpen,
  FileText,
  Loader2,
  MoreVertical,
  Pencil,
  Trash2,
  Upload,
  ArrowLeft,
  Move,
} from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const MAX_BYTES = 25 * 1024 * 1024;

type EntityType = "avatar" | "product";

interface EntityConfig {
  filesTable: "avatar_files" | "product_files";
  foldersTable: "avatar_folders" | "product_folders";
  bucket: "avatar-files" | "product-files";
  fk: "avatar_id" | "product_id";
  label: string;
}

const CONFIG: Record<EntityType, EntityConfig> = {
  avatar: {
    filesTable: "avatar_files",
    foldersTable: "avatar_folders",
    bucket: "avatar-files",
    fk: "avatar_id",
    label: "Avatar Files",
  },
  product: {
    filesTable: "product_files",
    foldersTable: "product_folders",
    bucket: "product-files",
    fk: "product_id",
    label: "Product Files",
  },
};

interface FileRow {
  id: string;
  user_id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  size_bytes: number;
  extraction_status: "pending" | "complete" | "failed" | "unsupported";
  created_at: string;
  folder_id: string | null;
}

interface FolderRow {
  id: string;
  user_id: string;
  parent_id: string | null;
  name: string;
  created_at: string;
}

function formatBytes(n: number): string {
  if (!n) return "0 B";
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

const statusVariant: Record<FileRow["extraction_status"], { label: string; cls: string }> = {
  pending: { label: "Extracting…", cls: "bg-info/10 text-info" },
  complete: { label: "Text extracted", cls: "bg-success/10 text-success" },
  unsupported: { label: "Descriptor only", cls: "bg-muted text-muted-foreground" },
  failed: { label: "Extraction failed", cls: "bg-destructive/10 text-destructive" },
};

interface Props {
  entityType: EntityType;
  entityId: string;
  ownerId: string;
  currentUserId: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function EntityFileExplorer({
  entityType,
  entityId,
  ownerId,
  currentUserId,
  open,
  onOpenChange,
}: Props) {
  const cfg = CONFIG[entityType];
  const { canManageActiveTeam } = useAuth();
  const isOwner = !!currentUserId && currentUserId === ownerId;
  // Team owners AND team admins may also manage context files for their members' entities.
  const canManage = isOwner || (!!currentUserId && canManageActiveTeam);
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<FolderRow | null>(null);
  const [renameValue, setRenameValue] = useState("");
  const [deleteFolderTarget, setDeleteFolderTarget] = useState<FolderRow | null>(null);
  const [deleteFileTarget, setDeleteFileTarget] = useState<FileRow | null>(null);
  const [newFolderOpen, setNewFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState("");
  const [previewFile, setPreviewFile] = useState<FileRow | null>(null);

  const foldersKey = ["entity-folders", entityType, entityId];
  const filesKey = ["entity-files", entityType, entityId];

  const { data: folders = [] } = useQuery({
    queryKey: foldersKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from(cfg.foldersTable)
        .select("id, user_id, parent_id, name, created_at")
        .eq(cfg.fk, entityId)
        .order("name", { ascending: true });
      if (error) throw error;
      return (data ?? []) as FolderRow[];
    },
    enabled: open && !!entityId,
  });

  const { data: files = [] } = useQuery({
    queryKey: filesKey,
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from(cfg.filesTable)
        .select("id, user_id, file_name, file_path, mime_type, size_bytes, extraction_status, created_at, folder_id")
        .eq(cfg.fk, entityId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as FileRow[];
    },
    enabled: open && !!entityId,
  });

  // Realtime
  useEffect(() => {
    if (!open || !entityId) return;
    const channel = supabase
      .channel(`entity-explorer-${entityType}-${entityId}`)
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: cfg.filesTable, filter: `${cfg.fk}=eq.${entityId}` },
        () => queryClient.invalidateQueries({ queryKey: filesKey }),
      )
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: cfg.foldersTable, filter: `${cfg.fk}=eq.${entityId}` },
        () => queryClient.invalidateQueries({ queryKey: foldersKey }),
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entityId, entityType]);

  const foldersById = useMemo(() => {
    const m = new Map<string, FolderRow>();
    for (const f of folders) m.set(f.id, f);
    return m;
  }, [folders]);

  const childrenByParent = useMemo(() => {
    const m = new Map<string | null, FolderRow[]>();
    for (const f of folders) {
      const arr = m.get(f.parent_id) ?? [];
      arr.push(f);
      m.set(f.parent_id, arr);
    }
    return m;
  }, [folders]);

  const breadcrumb = useMemo(() => {
    const path: FolderRow[] = [];
    let cur = currentFolderId ? foldersById.get(currentFolderId) : null;
    while (cur) {
      path.unshift(cur);
      cur = cur.parent_id ? foldersById.get(cur.parent_id) ?? null : null;
    }
    return path;
  }, [currentFolderId, foldersById]);

  const currentSubfolders = childrenByParent.get(currentFolderId) ?? [];
  const currentFiles = files.filter((f) => (f.folder_id ?? null) === currentFolderId);

  // Reset folder when reopening
  useEffect(() => {
    if (open) setCurrentFolderId(null);
  }, [open, entityId]);

  // ---- Mutations
  const createFolderMutation = useMutation({
    mutationFn: async (name: string) => {
      if (!currentUserId) throw new Error("Not authenticated");
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Folder name required");
      const { error } = await (supabase as any).from(cfg.foldersTable).insert({
        [cfg.fk]: entityId,
        user_id: currentUserId,
        parent_id: currentFolderId,
        name: trimmed.slice(0, 120),
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Folder created");
      setNewFolderOpen(false);
      setNewFolderName("");
      queryClient.invalidateQueries({ queryKey: foldersKey });
    },
    onError: (e: any) => toast.error(e.message || "Failed to create folder"),
  });

  const renameFolderMutation = useMutation({
    mutationFn: async ({ id, name }: { id: string; name: string }) => {
      const trimmed = name.trim();
      if (!trimmed) throw new Error("Folder name required");
      const { error } = await (supabase as any)
        .from(cfg.foldersTable)
        .update({ name: trimmed.slice(0, 120) })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Folder renamed");
      setRenameTarget(null);
      queryClient.invalidateQueries({ queryKey: foldersKey });
    },
    onError: (e: any) => toast.error(e.message || "Failed to rename"),
  });

  const deleteFolderMutation = useMutation({
    mutationFn: async (folder: FolderRow) => {
      const { error } = await (supabase as any).from(cfg.foldersTable).delete().eq("id", folder.id);
      if (error) throw error;
    },
    onSuccess: (_d, folder) => {
      toast.success("Folder deleted");
      if (currentFolderId === folder.id) setCurrentFolderId(folder.parent_id);
      setDeleteFolderTarget(null);
      queryClient.invalidateQueries({ queryKey: foldersKey });
      queryClient.invalidateQueries({ queryKey: filesKey });
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete folder"),
  });

  const moveFileMutation = useMutation({
    mutationFn: async ({ file, folderId }: { file: FileRow; folderId: string | null }) => {
      const { error } = await (supabase as any)
        .from(cfg.filesTable)
        .update({ folder_id: folderId })
        .eq("id", file.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("File moved");
      queryClient.invalidateQueries({ queryKey: filesKey });
    },
    onError: (e: any) => toast.error(e.message || "Failed to move"),
  });

  const deleteFileMutation = useMutation({
    mutationFn: async (f: FileRow) => {
      const { error: stErr } = await supabase.storage.from(cfg.bucket).remove([f.file_path]);
      if (stErr && !/not.?found|does not exist/i.test(stErr.message || "")) throw stErr;
      const { error: dbErr } = await (supabase as any)
        .from(cfg.filesTable)
        .delete()
        .eq("id", f.id);
      if (dbErr) throw dbErr;
    },
    onSuccess: () => {
      toast.success("File deleted");
      setDeleteFileTarget(null);
      queryClient.invalidateQueries({ queryKey: filesKey });
    },
    onError: (e: any) => toast.error(e.message || "Failed to delete"),
  });

  const handleUpload = async (file: File) => {
    if (!currentUserId) return;
    if (file.size > MAX_BYTES) {
      toast.error("File must be 25 MB or smaller");
      return;
    }
    setUploading(true);
    const ts = Date.now();
    const path = `${currentUserId}/${entityId}/${ts}_${safeName(file.name)}`;
    try {
      const { error: upErr } = await supabase.storage.from(cfg.bucket).upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (upErr) throw upErr;

      const { data: inserted, error: insErr } = await (supabase as any)
        .from(cfg.filesTable)
        .insert({
          [cfg.fk]: entityId,
          user_id: currentUserId,
          folder_id: currentFolderId,
          file_name: file.name,
          file_path: path,
          mime_type: file.type || null,
          size_bytes: file.size,
          extraction_status: "pending",
        })
        .select("id, file_path")
        .single();
      if (insErr) throw insErr;

      queryClient.invalidateQueries({ queryKey: filesKey });
      toast.success("File uploaded");

      supabase.functions
        .invoke("extract-file-text", {
          body: {
            table: cfg.filesTable,
            bucket: cfg.bucket,
            file_id: inserted.id,
            file_path: inserted.file_path,
          },
        })
        .then(() => queryClient.invalidateQueries({ queryKey: filesKey }))
        .catch(() => { /* status will reflect failure */ });
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDownload = async (f: FileRow) => {
    const { data, error } = await supabase.storage.from(cfg.bucket).createSignedUrl(f.file_path, 60);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not generate download link");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl w-[95vw] max-h-[85vh] p-0 glass-panel">
          <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/50">
            <DialogTitle className="text-base">{cfg.label}</DialogTitle>
            <DialogDescription className="text-xs">
              {canManage
                ? "Organize files into folders. All files are automatically used as AI context."
                : "Read-only view of context files."}
            </DialogDescription>
          </DialogHeader>

          <div className="grid grid-cols-[220px_1fr] min-h-[480px] max-h-[calc(85vh-80px)]">
            {/* Left: tree */}
            <div className="border-r border-border/50 overflow-y-auto p-3 space-y-0.5">
              <FolderNode
                label="All Files"
                icon={<FolderOpen className="h-4 w-4" />}
                active={currentFolderId === null}
                onClick={() => setCurrentFolderId(null)}
                depth={0}
              />
              <FolderTree
                parentId={null}
                childrenByParent={childrenByParent}
                currentFolderId={currentFolderId}
                onSelect={setCurrentFolderId}
                depth={1}
              />
            </div>

            {/* Right: contents */}
            <div className="flex flex-col min-h-0">
              {/* Toolbar */}
              <div className="flex items-center justify-between gap-2 px-4 py-2.5 border-b border-border/50">
                <Breadcrumb
                  path={breadcrumb}
                  onJump={(id) => setCurrentFolderId(id)}
                />
                {canManage && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <Button
                      size="sm"
                      variant="outline"
                      className="border-border gap-1.5 h-8"
                      onClick={() => {
                        setNewFolderName("");
                        setNewFolderOpen(true);
                      }}
                    >
                      <FolderPlus className="h-3.5 w-3.5" /> New Folder
                    </Button>
                    <input
                      ref={inputRef}
                      type="file"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) handleUpload(f);
                      }}
                    />
                    <Button
                      size="sm"
                      onClick={() => inputRef.current?.click()}
                      disabled={uploading}
                      className="gradient-primary text-primary-foreground gap-1.5 h-8"
                    >
                      {uploading ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Upload className="h-3.5 w-3.5" />
                      )}
                      Upload
                    </Button>
                  </div>
                )}
              </div>

              {/* Contents */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {currentFolderId !== null && (
                  <button
                    onClick={() => {
                      const cur = foldersById.get(currentFolderId);
                      setCurrentFolderId(cur?.parent_id ?? null);
                    }}
                    className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1"
                  >
                    <ArrowLeft className="h-3 w-3" /> Up
                  </button>
                )}

                {currentSubfolders.length === 0 && currentFiles.length === 0 ? (
                  <p className="text-xs text-muted-foreground italic">
                    This folder is empty.
                  </p>
                ) : (
                  <>
                    {currentSubfolders.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Folders
                        </h4>
                        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                          {currentSubfolders.map((folder) => (
                            <div
                              key={folder.id}
                              onDoubleClick={() => setCurrentFolderId(folder.id)}
                              className="group flex items-center gap-2 rounded-lg border border-border/50 bg-muted/10 p-2.5 cursor-pointer hover:border-primary/40"
                              onClick={() => setCurrentFolderId(folder.id)}
                            >
                              <Folder className="h-4 w-4 text-primary shrink-0" />
                              <span className="text-sm text-foreground truncate flex-1">
                                {folder.name}
                              </span>
                              {canManage && (
                                <DropdownMenu>
                                  <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-6 w-6 opacity-0 group-hover:opacity-100"
                                    >
                                      <MoreVertical className="h-3.5 w-3.5" />
                                    </Button>
                                  </DropdownMenuTrigger>
                                  <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                                    <DropdownMenuItem
                                      onClick={() => {
                                        setRenameTarget(folder);
                                        setRenameValue(folder.name);
                                      }}
                                    >
                                      <Pencil className="h-3.5 w-3.5 mr-2" /> Rename
                                    </DropdownMenuItem>
                                    <DropdownMenuItem
                                      className="text-destructive focus:text-destructive"
                                      onClick={() => setDeleteFolderTarget(folder)}
                                    >
                                      <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                                    </DropdownMenuItem>
                                  </DropdownMenuContent>
                                </DropdownMenu>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {currentFiles.length > 0 && (
                      <div className="space-y-1.5">
                        <h4 className="text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Files
                        </h4>
                        <ul className="space-y-2">
                          {currentFiles.map((f) => {
                            const s = statusVariant[f.extraction_status];
                            return (
                              <li
                                key={f.id}
                                className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/10 p-3 hover:border-primary/40 cursor-pointer transition-colors"
                                onClick={() => setPreviewFile(f)}
                              >
                                <div className="rounded-md bg-muted/50 p-2 shrink-0">
                                  <FileText className="h-4 w-4 text-muted-foreground" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <p className="text-sm font-medium text-foreground truncate">
                                    {f.file_name}
                                  </p>
                                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                                    <span className="text-[11px] text-muted-foreground">
                                      {f.mime_type || "unknown"} · {formatBytes(f.size_bytes)} ·{" "}
                                      {formatDistanceToNow(new Date(f.created_at), {
                                        addSuffix: true,
                                      })}
                                    </span>
                                    <Badge
                                      variant="secondary"
                                      className={`text-[10px] ${s.cls}`}
                                    >
                                      {s.label}
                                    </Badge>
                                  </div>
                                </div>
                                <Button
                                  size="icon"
                                  variant="ghost"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleDownload(f);
                                  }}
                                  aria-label="Download"
                                >
                                  <Download className="h-4 w-4" />
                                </Button>
                                {canManage && (
                                  <DropdownMenu>
                                    <DropdownMenuTrigger asChild onClick={(e) => e.stopPropagation()}>
                                      <Button size="icon" variant="ghost" aria-label="More">
                                        <MoreVertical className="h-4 w-4" />
                                      </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" onClick={(e) => e.stopPropagation()}>
                                      <DropdownMenuLabel className="text-xs">
                                        <Move className="h-3 w-3 inline mr-1" /> Move to
                                      </DropdownMenuLabel>
                                      <DropdownMenuItem
                                        disabled={f.folder_id === null}
                                        onClick={() =>
                                          moveFileMutation.mutate({ file: f, folderId: null })
                                        }
                                      >
                                        All Files (root)
                                      </DropdownMenuItem>
                                      {folders
                                        .filter((fo) => fo.id !== f.folder_id)
                                        .map((fo) => (
                                          <DropdownMenuItem
                                            key={fo.id}
                                            onClick={() =>
                                              moveFileMutation.mutate({
                                                file: f,
                                                folderId: fo.id,
                                              })
                                            }
                                          >
                                            {folderPath(fo, foldersById)}
                                          </DropdownMenuItem>
                                        ))}
                                      <DropdownMenuSeparator />
                                      <DropdownMenuItem
                                        className="text-destructive focus:text-destructive"
                                        onClick={() => setDeleteFileTarget(f)}
                                      >
                                        <Trash2 className="h-3.5 w-3.5 mr-2" /> Delete
                                      </DropdownMenuItem>
                                    </DropdownMenuContent>
                                  </DropdownMenu>
                                )}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* New folder dialog */}
      <Dialog open={newFolderOpen} onOpenChange={setNewFolderOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>New Folder</DialogTitle>
          </DialogHeader>
          <Input
            value={newFolderName}
            onChange={(e) => setNewFolderName(e.target.value)}
            placeholder="Folder name"
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                createFolderMutation.mutate(newFolderName);
              }
            }}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setNewFolderOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => createFolderMutation.mutate(newFolderName)}
              disabled={createFolderMutation.isPending || !newFolderName.trim()}
              className="gradient-primary text-primary-foreground"
            >
              Create
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Rename folder dialog */}
      <Dialog open={!!renameTarget} onOpenChange={(o) => !o && setRenameTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Rename Folder</DialogTitle>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            autoFocus
            onKeyDown={(e) => {
              if (e.key === "Enter" && renameTarget) {
                e.preventDefault();
                renameFolderMutation.mutate({ id: renameTarget.id, name: renameValue });
              }
            }}
          />
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setRenameTarget(null)}>
              Cancel
            </Button>
            <Button
              onClick={() =>
                renameTarget &&
                renameFolderMutation.mutate({ id: renameTarget.id, name: renameValue })
              }
              disabled={renameFolderMutation.isPending || !renameValue.trim()}
              className="gradient-primary text-primary-foreground"
            >
              Save
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete folder confirm */}
      <AlertDialog
        open={!!deleteFolderTarget}
        onOpenChange={(o) => !o && setDeleteFolderTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete folder?</AlertDialogTitle>
            <AlertDialogDescription>
              Files inside <strong>{deleteFolderTarget?.name}</strong> will be moved to
              All Files. Any subfolders will be deleted along with it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() =>
                deleteFolderTarget && deleteFolderMutation.mutate(deleteFolderTarget)
              }
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Delete file confirm */}
      <AlertDialog
        open={!!deleteFileTarget}
        onOpenChange={(o) => !o && setDeleteFileTarget(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete file?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently remove <strong>{deleteFileTarget?.file_name}</strong>.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => deleteFileTarget && deleteFileMutation.mutate(deleteFileTarget)}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* File preview */}
      <FilePreviewDialog
        bucket={cfg.bucket}
        file={previewFile}
        open={!!previewFile}
        onOpenChange={(o) => { if (!o) setPreviewFile(null); }}
        canDelete={canManage}
        onDelete={(f) => {
          setPreviewFile(null);
          setDeleteFileTarget(f as FileRow);
        }}
      />
    </>
  );
}

function folderPath(folder: FolderRow, byId: Map<string, FolderRow>): string {
  const parts: string[] = [];
  let cur: FolderRow | undefined = folder;
  while (cur) {
    parts.unshift(cur.name);
    cur = cur.parent_id ? byId.get(cur.parent_id) : undefined;
  }
  return parts.join(" / ");
}

function FolderNode({
  label,
  icon,
  active,
  onClick,
  depth,
}: {
  label: string;
  icon: React.ReactNode;
  active: boolean;
  onClick: () => void;
  depth: number;
}) {
  return (
    <button
      onClick={onClick}
      style={{ paddingLeft: `${depth * 12 + 8}px` }}
      className={`w-full flex items-center gap-2 text-left text-sm rounded-md py-1.5 pr-2 transition-colors ${
        active ? "bg-primary/15 text-foreground" : "text-muted-foreground hover:bg-muted/40 hover:text-foreground"
      }`}
    >
      {icon}
      <span className="truncate">{label}</span>
    </button>
  );
}

function FolderTree({
  parentId,
  childrenByParent,
  currentFolderId,
  onSelect,
  depth,
}: {
  parentId: string | null;
  childrenByParent: Map<string | null, FolderRow[]>;
  currentFolderId: string | null;
  onSelect: (id: string) => void;
  depth: number;
}) {
  const children = childrenByParent.get(parentId) ?? [];
  if (children.length === 0) return null;
  return (
    <>
      {children.map((c) => (
        <div key={c.id}>
          <FolderNode
            label={c.name}
            icon={<Folder className="h-4 w-4" />}
            active={currentFolderId === c.id}
            onClick={() => onSelect(c.id)}
            depth={depth}
          />
          <FolderTree
            parentId={c.id}
            childrenByParent={childrenByParent}
            currentFolderId={currentFolderId}
            onSelect={onSelect}
            depth={depth + 1}
          />
        </div>
      ))}
    </>
  );
}

function Breadcrumb({
  path,
  onJump,
}: {
  path: FolderRow[];
  onJump: (id: string | null) => void;
}) {
  return (
    <div className="flex items-center gap-1 text-xs text-muted-foreground min-w-0 overflow-hidden">
      <button
        onClick={() => onJump(null)}
        className="hover:text-foreground truncate"
      >
        All Files
      </button>
      {path.map((p) => (
        <span key={p.id} className="flex items-center gap-1 min-w-0">
          <ChevronRight className="h-3 w-3 shrink-0" />
          <button
            onClick={() => onJump(p.id)}
            className="hover:text-foreground truncate"
          >
            {p.name}
          </button>
        </span>
      ))}
    </div>
  );
}
