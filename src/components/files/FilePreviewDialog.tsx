import { useEffect, useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { Download, Trash2, Loader2, FileText } from "lucide-react";
import ReactMarkdown from "react-markdown";
import { sanitizeHtml } from "@/lib/sanitizeHtml";

const SIGNED_URL_TTL = 300;

interface PreviewFile {
  id: string;
  file_name: string;
  file_path: string;
  mime_type: string | null;
  size_bytes: number;
}

interface Props {
  bucket: string;
  file: PreviewFile | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  canDelete?: boolean;
  onDelete?: (file: PreviewFile) => void;
}

type Kind = "image" | "pdf" | "text" | "markdown" | "docx" | "other";

function classify(file: PreviewFile): Kind {
  const mime = (file.mime_type || "").toLowerCase();
  const name = file.file_name.toLowerCase();
  if (mime.startsWith("image/")) return "image";
  if (mime === "application/pdf" || name.endsWith(".pdf")) return "pdf";
  if (
    mime ===
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document" ||
    name.endsWith(".docx")
  )
    return "docx";
  if (name.endsWith(".md") || name.endsWith(".markdown") || mime === "text/markdown")
    return "markdown";
  if (
    mime.startsWith("text/") ||
    /\.(txt|log|csv|json|xml|yaml|yml|ini|conf|env|html?|tsv)$/i.test(name)
  )
    return "text";
  return "other";
}

function formatBytes(n: number): string {
  if (!n) return "0 B";
  if (n < 1024) return `${String(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / (1024 * 1024)).toFixed(2)} MB`;
}

export function FilePreviewDialog({
  bucket,
  file,
  open,
  onOpenChange,
  canDelete,
  onDelete,
}: Props) {
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);

  const kind = useMemo(() => (file ? classify(file) : "other"), [file]);

  useEffect(() => {
    if (!open || !file) {
      setSignedUrl(null);
      setUrlError(null);
      return;
    }
    let cancelled = false;
    setLoadingUrl(true);
    setUrlError(null);
    supabase.storage
      .from(bucket)
      .createSignedUrl(file.file_path, SIGNED_URL_TTL)
      .then(({ data, error }) => {
        if (cancelled) return;
        if (error || !data?.signedUrl) {
          setUrlError(error?.message || "Could not load file");
        } else {
          setSignedUrl(data.signedUrl);
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingUrl(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, file, bucket]);

  const refreshSignedUrl = async () => {
    if (!file) return null;
    const { data } = await supabase.storage
      .from(bucket)
      .createSignedUrl(file.file_path, SIGNED_URL_TTL);
    if (data?.signedUrl) {
      setSignedUrl(data.signedUrl);
      return data.signedUrl;
    }
    return null;
  };

  const handleDownload = async () => {
    if (!file) return;
    const { data, error } = await supabase.storage
      .from(bucket)
      .createSignedUrl(file.file_path, 60);
    if (error || !data?.signedUrl) {
      toast.error(error?.message || "Could not generate download link");
      return;
    }
    window.open(data.signedUrl, "_blank", "noopener,noreferrer");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-[95vw] max-h-[90vh] p-0 glass-panel flex flex-col">
        <DialogHeader className="px-5 pt-5 pb-3 border-b border-border/50">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <DialogTitle className="text-base truncate">
                {file?.file_name ?? "Preview"}
              </DialogTitle>
              <DialogDescription className="text-xs flex items-center gap-2 mt-1">
                <Badge variant="secondary" className="text-[10px]">
                  {file?.mime_type || "unknown"}
                </Badge>
                <span>{file ? formatBytes(file.size_bytes) : ""}</span>
              </DialogDescription>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                size="sm"
                variant="outline"
                onClick={handleDownload}
                className="gap-1.5 border-border h-8"
              >
                <Download className="h-3.5 w-3.5" /> Download
              </Button>
              {canDelete && file && onDelete && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => { onDelete(file); }}
                  className="text-destructive hover:text-destructive hover:bg-destructive/10 h-8"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden min-h-[400px] bg-muted/5">
          {loadingUrl ? (
            <CenteredLoader />
          ) : urlError || !signedUrl || !file ? (
            <NoPreview message={urlError || "Could not load file."} />
          ) : (
            <PreviewBody
              kind={kind}
              file={file}
              signedUrl={signedUrl}
              refreshSignedUrl={refreshSignedUrl}
            />
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function PreviewBody({
  kind,
  file,
  signedUrl,
  refreshSignedUrl,
}: {
  kind: Kind;
  file: PreviewFile;
  signedUrl: string;
  refreshSignedUrl: () => Promise<string | null>;
}) {
  if (kind === "image") {
    return (
      <div className="h-full w-full flex items-center justify-center p-4 overflow-auto">
        <img
          src={signedUrl}
          alt={file.file_name}
          className="max-h-[70vh] max-w-full object-contain rounded-md"
          onError={async (e) => {
            const fresh = await refreshSignedUrl();
            if (fresh) (e.target as HTMLImageElement).src = fresh;
          }}
        />
      </div>
    );
  }
  if (kind === "pdf") {
    return (
      <iframe
        src={signedUrl}
        title={file.file_name}
        className="w-full h-[75vh] border-0 bg-background"
      />
    );
  }
  if (kind === "text" || kind === "markdown") {
    return <TextPreview kind={kind} signedUrl={signedUrl} />;
  }
  if (kind === "docx") {
    return <DocxPreview signedUrl={signedUrl} />;
  }
  return <NoPreview message="Preview not available for this file type." />;
}

function TextPreview({ kind, signedUrl }: { kind: Kind; signedUrl: string }) {
  const [content, setContent] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setContent(null);
    setError(null);
    fetch(signedUrl)
      .then((r) => {
        if (!r.ok) throw new Error(`Failed to fetch (${String(r.status)})`);
        return r.text();
      })
      .then((t) => {
        if (!cancelled) setContent(t);
      })
      .catch((e) => {
        if (!cancelled) setError(e?.message || "Failed to load file");
      });
    return () => {
      cancelled = true;
    };
  }, [signedUrl]);

  if (error) return <NoPreview message={error} />;
  if (content === null) return <CenteredLoader />;

  if (kind === "markdown") {
    return (
      <div className="h-full overflow-auto p-6">
        <div className="chat-prose max-w-none break-words">
          <ReactMarkdown>{content}</ReactMarkdown>
        </div>
      </div>
    );
  }
  return (
    <pre className="h-full overflow-auto p-6 text-xs text-foreground whitespace-pre-wrap break-words font-mono">
      {content}
    </pre>
  );
}

function DocxPreview({ signedUrl }: { signedUrl: string }) {
  const [html, setHtml] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setHtml(null);
    setError(null);
    (async () => {
      try {
        const res = await fetch(signedUrl);
        if (!res.ok) throw new Error(`Failed to fetch (${String(res.status)})`);
        const buf = await res.arrayBuffer();
        const mammoth = await import("mammoth/mammoth.browser");
        const { value } = await mammoth.convertToHtml({ arrayBuffer: buf });
        if (!cancelled) setHtml(value);
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "DOCX conversion failed");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [signedUrl]);

  if (error) return <NoPreview message={error} />;
  if (html === null) return <CenteredLoader />;
  return (
    <div className="h-full overflow-auto p-6">
      <div
        className="chat-prose max-w-none break-words"
        dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}
      />
    </div>
  );
}

function CenteredLoader() {
  return (
    <div className="h-full w-full flex items-center justify-center">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
    </div>
  );
}

function NoPreview({ message }: { message: string }) {
  return (
    <div className="h-full w-full flex flex-col items-center justify-center gap-2 text-center p-8">
      <div className="rounded-full bg-muted/40 p-3">
        <FileText className="h-5 w-5 text-muted-foreground" />
      </div>
      <p className="text-sm text-foreground">{message}</p>
      <p className="text-xs text-muted-foreground">
        Use the Download button above to save the file.
      </p>
    </div>
  );
}
