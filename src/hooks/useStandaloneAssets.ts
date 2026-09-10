// React Query bindings for the Standalone Assets library and detail view.

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteStandaloneAsset,
  getStandaloneAsset,
  listStandaloneAssetImages,
  listStandaloneAssetVersions,
  listStandaloneAssets,
  regenerateStandaloneAsset,
  renameStandaloneAsset,
  restoreStandaloneAssetVersion,
  retryStandaloneAssetImages,
  saveStandaloneAssetEdit,
  type ListStandaloneAssetsParams,
} from "@/lib/standaloneAssetsApi";

export function useStandaloneAssets(params: ListStandaloneAssetsParams) {
  return useQuery({
    queryKey: ["standalone-assets", params.search ?? "", params.assetType ?? "all", params.page ?? 0],
    queryFn: () => listStandaloneAssets(params),
    staleTime: 10_000,
  });
}

export function useStandaloneAsset(assetId: string | undefined) {
  return useQuery({
    queryKey: ["standalone-asset", assetId],
    queryFn: () => getStandaloneAsset(assetId!),
    enabled: !!assetId,
  });
}

/** Images poll while any variation is still queued or generating. */
export function useStandaloneAssetImages(assetId: string | undefined) {
  return useQuery({
    queryKey: ["standalone-asset-images", assetId],
    queryFn: () => listStandaloneAssetImages(assetId!),
    enabled: !!assetId,
    refetchInterval: (query) => {
      const rows = query.state.data ?? [];
      return rows.some((r) => r.status === "queued" || r.status === "generating") ? 5_000 : false;
    },
  });
}

export function useStandaloneAssetVersions(assetId: string | undefined) {
  return useQuery({
    queryKey: ["standalone-asset-versions", assetId],
    queryFn: () => listStandaloneAssetVersions(assetId!),
    enabled: !!assetId,
  });
}

export function useStandaloneAssetMutations(assetId: string | undefined) {
  const qc = useQueryClient();
  const invalidate = () => {
    qc.invalidateQueries({ queryKey: ["standalone-asset", assetId] });
    qc.invalidateQueries({ queryKey: ["standalone-asset-versions", assetId] });
    qc.invalidateQueries({ queryKey: ["standalone-asset-images", assetId] });
    qc.invalidateQueries({ queryKey: ["standalone-assets"] });
  };

  return {
    rename: useMutation({
      mutationFn: (title: string) => renameStandaloneAsset(assetId!, title),
      onSuccess: invalidate,
    }),
    saveEdit: useMutation({
      mutationFn: (vars: { content: Record<string, unknown>; textContent: string }) =>
        saveStandaloneAssetEdit(assetId!, vars.content, vars.textContent),
      onSuccess: invalidate,
    }),
    restore: useMutation({
      mutationFn: (versionNumber: number) => restoreStandaloneAssetVersion(assetId!, versionNumber),
      onSuccess: invalidate,
    }),
    regenerate: useMutation({
      mutationFn: (instructions?: string) => regenerateStandaloneAsset(assetId!, instructions),
      onSuccess: invalidate,
    }),
    retryImages: useMutation({
      mutationFn: (onlyIndex?: number) => retryStandaloneAssetImages(assetId!, onlyIndex),
      onSuccess: () => qc.invalidateQueries({ queryKey: ["standalone-asset-images", assetId] }),
    }),
    remove: useMutation({
      mutationFn: () => deleteStandaloneAsset(assetId!),
      onSuccess: () => qc.invalidateQueries({ queryKey: ["standalone-assets"] }),
    }),
  };
}
