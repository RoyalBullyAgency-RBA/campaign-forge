import { useRef, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { Upload, Download, Trash2, FileText, Loader2 } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

const MAX_BYTES = 25 * 1024 * 1024;
const BUCKET = "team-files";

interface TeamFile {
  id: string;
  team_id: string;
  uploaded_by: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  size_bytes: number;
  extraction_status: "pending" | "complete" | "failed" | "unsupported";
  created_at: string;
}

function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

function safeName(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 120);
}

const statusVariant: Record<TeamFile["extraction_status"], { label: string; cls: string }> = {
  pending: { label: "Extracting…", cls: "bg-info/10 text-info" },
  complete: { label: "Text extracted", cls: "bg-success/10 text-success" },
  unsupported: { label: "Descriptor only", cls: "bg-muted text-muted-foreground" },
  failed: { label: "Extraction failed", cls: "bg-destructive/10 text-destructive" },
};

interface Props {
  teamId: string;
  /** Owner can upload/delete. Members/admins can view only. */
  canManageTeamFiles: boolean;
  currentUserId: string | null;
}

export function TeamFilesPanel({ teamId, canManageTeamFiles, currentUserId }: Props) {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  const { data: files = [], isLoading, isError, refetch } = useQuery({
    queryKey: ["team-files", teamId],
    queryFn: async () => {
      const { data, error } = await (supabase as any)
        .from("team_files")
        .select("*")
        .eq("team_id", teamId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data ?? []) as TeamFile[];
    },
    enabled: !!teamId,
  });

  const handleUpload = async (file: File) => {
    if (!currentUserId || !canManageTeamFiles) return;
    if (file.size > MAX_BYTES) {
      toast.error("File must be 25 MB or smaller");
      return;
    }
    setUploading(true);
    const ts = Date.now();
    const path = `${teamId}/${ts}_${safeName(file.name)}`;
    try {
      const { error: upErr } = await supabase.storage.from(BUCKET).upload(path, file, {
        contentType: file.type || "application/octet-stream",
        upsert: false,
      });
      if (upErr) throw upErr;

      const { data: inserted, error: insErr } = await (supabase as any)
        .from("team_files")
        .insert({
          team_id: teamId,
          uploaded_by: currentUserId,
          file_name: file.name,
          file_path: path,
          mime_type: file.type || null,
          size_bytes: file.size,
          extraction_status: "pending",
        })
        .select("id, file_path")
        .single();
      if (insErr) throw insErr;

      queryClient.invalidateQueries({ queryKey: ["team-files", teamId] });
      toast.success("File uploaded");

      supabase.functions.invoke("extract-file-text", {
        body: {
          table: "team_files",
          bucket: BUCKET,
          file_id: inserted.id,
          file_path: inserted.file_path,
        },
      }).then(() => {
        queryClient.invalidateQueries({ queryKey: ["team-files", teamId] });
      }).catch(() => { /* status reflects failure */ });
    } catch (err: any) {
      toast.error(err.message || "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const deleteMutation = useMutation({
    mutationFn: async (f: TeamFile) => {
      const { error: stErr } = await supabase.storage.from(BUCKET).remove([f.file_path]);
      if (stErr && !/not.?found|does not exist/i.test(stErr.message || "")) throw stErr;
      const { error: dbErr } = await (supabase as any)
        .from("team_files")
        .delete()
        .eq("id", f.id);
      if (dbErr) throw dbErr;
    },
    onSuccess: () => {
      toast.success("File deleted");
      queryClient.invalidateQueries({ queryKey: ["team-files", teamId] });
    },
    onError: (err: any) => toast.error(err.message),
  });

  const handleDownload = async (f: TeamFile) => {
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.file_path, 60);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not generate download link");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <div className="glass-panel rounded-xl p-5 space-y-4">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Team context files</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            These files are used as background context for future campaign generations in this team.
          </p>
        </div>
        {canManageTeamFiles && (
          <>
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
              className="gradient-primary text-primary-foreground gap-1.5"
            >
              {uploading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />}
              Upload
            </Button>
          </>
        )}
      </div>

      {isLoading ? (
        <p className="text-xs text-muted-foreground italic">Loading files…</p>
      ) : isError ? (
        <div className="flex items-center justify-between">
          <p className="text-xs text-destructive">Failed to load files.</p>
          <Button size="sm" variant="ghost" onClick={() => refetch()}>Retry</Button>
        </div>
      ) : files.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No team files yet.</p>
      ) : (
        <ul className="space-y-2">
          {files.map((f) => {
            const s = statusVariant[f.extraction_status];
            return (
              <li
                key={f.id}
                className="flex items-center gap-3 rounded-lg border border-border/50 bg-muted/10 p-3"
              >
                <div className="rounded-md bg-muted/50 p-2 shrink-0">
                  <FileText className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground truncate">{f.file_name}</p>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 mt-0.5">
                    <span className="text-[11px] text-muted-foreground">
                      {f.mime_type || "unknown"} · {formatBytes(f.size_bytes)} ·{" "}
                      {formatDistanceToNow(new Date(f.created_at), { addSuffix: true })}
                    </span>
                    <Badge variant="secondary" className={`text-[10px] ${s.cls}`}>{s.label}</Badge>
                  </div>
                </div>
                <Button
                  size="icon"
                  variant="ghost"
                  onClick={() => handleDownload(f)}
                  aria-label="Download"
                >
                  <Download className="h-4 w-4" />
                </Button>
                {canManageTeamFiles && (
                  <Button
                    size="icon"
                    variant="ghost"
                    onClick={() => deleteMutation.mutate(f)}
                    disabled={deleteMutation.isPending}
                    className="text-destructive hover:text-destructive hover:bg-destructive/10"
                    aria-label="Delete"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
