// Standalone Assets library — every deliverable saved out of AI Chat.

import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { FileText, ImageIcon, Search, Sparkles } from "lucide-react";
import { CANONICAL_ASSET_TYPES } from "@/lib/aiChatApi";
import { ASSET_TYPE_LABELS } from "@/lib/schemas/campaign";
import { useStandaloneAssets } from "@/hooks/useStandaloneAssets";
import { STANDALONE_ASSETS_PAGE_SIZE } from "@/lib/standaloneAssetsApi";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import { useDebounce } from "@/hooks/useDebounce";
import { APP_NAME } from "@/lib/brand";

function label(type: string) {
  return ASSET_TYPE_LABELS[type] ?? type.replace(/_/g, " ");
}

export default function AssetsPage() {
  useDocumentMeta({
    title: `Assets | ${APP_NAME}`,
    description: "Browse, search and manage the standalone marketing deliverables you saved from AI Chat.",
  });

  const [search, setSearch] = useState("");
  const [assetType, setAssetType] = useState<string>("all");
  const [page, setPage] = useState(0);
  const debouncedSearch = useDebounce(search, 300);

  const { data, isLoading, isError } = useStandaloneAssets({
    search: debouncedSearch,
    assetType,
    page,
  });

  const assets = data?.assets ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / STANDALONE_ASSETS_PAGE_SIZE));

  const typeOptions = useMemo(
    () => CANONICAL_ASSET_TYPES.map((t) => ({ value: t, label: label(t) })),
    [],
  );

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight">Assets</h1>
        <p className="text-sm text-muted-foreground">
          Deliverables you saved from AI Chat. Each one is an independent snapshot — editing or deleting
          an asset never changes the conversation it came from.
        </p>
      </header>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(0);
            }}
            placeholder="Search assets by title or content"
            className="pl-9"
            aria-label="Search assets"
          />
        </div>
        <Select
          value={assetType}
          onValueChange={(v) => {
            setAssetType(v);
            setPage(0);
          }}
        >
          <SelectTrigger className="sm:w-56" aria-label="Filter by asset type">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            {typeOptions.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-36 rounded-lg" />
          ))}
        </div>
      ) : isError ? (
        <Card>
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            We couldn't load your assets. Please refresh and try again.
          </CardContent>
        </Card>
      ) : assets.length === 0 ? (
        <Card>
          <CardContent className="py-14 flex flex-col items-center gap-3 text-center">
            <Sparkles className="h-8 w-8 text-muted-foreground" />
            <div>
              <p className="font-medium">No assets yet</p>
              <p className="text-sm text-muted-foreground max-w-md">
                {debouncedSearch || assetType !== "all"
                  ? "No assets match your search. Try a different term or filter."
                  : "Open AI Chat from the top bar, generate a deliverable, then choose Save as Asset to keep it here."}
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {assets.map((asset) => (
            <Link key={asset.id} to={`/assets/${asset.id}`} className="group">
              <Card className="h-full transition-colors group-hover:border-primary/50">
                <CardHeader className="pb-2">
                  <div className="flex items-start justify-between gap-2">
                    <CardTitle className="text-base line-clamp-2">{asset.title}</CardTitle>
                    <Badge variant="secondary" className="shrink-0">
                      v{asset.version_number}
                    </Badge>
                  </div>
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    {asset.asset_type === "image_prompts" || asset.asset_type === "banner_graphics" ? (
                      <ImageIcon className="h-3.5 w-3.5" />
                    ) : (
                      <FileText className="h-3.5 w-3.5" />
                    )}
                    {label(asset.asset_type)}
                  </div>
                </CardHeader>
                <CardContent>
                  <p className="text-sm text-muted-foreground line-clamp-3">
                    {asset.text_content?.slice(0, 240) || "No preview available."}
                  </p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Updated {new Date(asset.updated_at).toLocaleDateString()}
                  </p>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <span className="text-sm text-muted-foreground">
            Page {page + 1} of {totalPages} · {total} assets
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page === 0} onClick={() => setPage((p) => p - 1)}>
              Previous
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page + 1 >= totalPages}
              onClick={() => setPage((p) => p + 1)}
            >
              Next
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
