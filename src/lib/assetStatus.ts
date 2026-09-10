type AssetStatusLike = {
  id?: string | null;
  asset_type?: string | null;
  status?: string | null;
  content?: unknown;
};

type AssetImageStatusLike = {
  campaign_asset_id?: string | null;
  status?: string | null;
};

type AutomationJobLike = {
  job_type?: string | null;
  status?: string | null;
  payload?: Record<string, unknown> | unknown | null;
};

const IMAGE_ASSET_TYPES = new Set([
  "ad_copy",
  "social_captions",
  "email_copy",
  "banner_graphics",
  "image_prompts",
  "landing_page_copy",
  "blog_post",
]);

const ACTIVE_JOB_STATUSES = new Set(["queued", "running"]);
const ACTIVE_IMAGE_STATUSES = new Set(["queued", "generating"]);

function getStructuredContent(asset: AssetStatusLike | null | undefined) {
  const content = asset?.content;
  if (!content || typeof content !== "object" || Array.isArray(content)) return null;

  const structured = (content as Record<string, unknown>).structured;
  if (!structured || typeof structured !== "object" || Array.isArray(structured)) return null;

  return structured as Record<string, unknown>;
}

function getArrayLength(value: unknown) {
  return Array.isArray(value) ? value.length : 0;
}

export function assetTypeRequiresImages(assetType?: string | null) {
  return Boolean(assetType && IMAGE_ASSET_TYPES.has(assetType));
}

export function getExpectedImageCount(asset: AssetStatusLike | null | undefined) {
  const assetType = asset?.asset_type ?? null;
  if (!assetTypeRequiresImages(assetType)) return 0;

  const structured = getStructuredContent(asset);
  if (!structured) return 1;

  switch (assetType) {
    case "banner_graphics":
      return Math.max(1, getArrayLength(structured.banner_items));
    case "image_prompts":
      return Math.max(1, getArrayLength(structured.image_prompts));
    case "landing_page_copy": {
      const benefitCount = getArrayLength(structured.benefit_sections);
      return Math.max(1, Math.min(10, 1 + benefitCount + 1 + 1));
    }
    default:
      return 1;
  }
}

export function getEffectiveAssetStatus(
  asset: AssetStatusLike | null | undefined,
  imageRows: AssetImageStatusLike[] = [],
  jobs: AutomationJobLike[] = []
) {
  const baseStatus = asset?.status ?? "draft";
  const assetType = asset?.asset_type ?? null;
  const assetId = asset?.id ?? null;

  if (!assetTypeRequiresImages(assetType)) return baseStatus;
  if (baseStatus === "failed" || baseStatus === "draft" || baseStatus === "archived") return baseStatus;
  // Only evaluate image rows once the base asset has actually been generated.
  if (baseStatus === "queued" || baseStatus === "generating") return baseStatus;

  const expectedImageCount = getExpectedImageCount(asset);
  const relatedImages = imageRows.filter((row) => row.campaign_asset_id === assetId);

  const completedImageCount = relatedImages.filter((row) => row.status === "completed").length;
  const failedImageCount = relatedImages.filter((row) => row.status === "failed").length;

  // Only mark the whole asset as failed if ALL images failed (none completed)
  if (failedImageCount > 0 && completedImageCount === 0 && relatedImages.length > 0) {
    const activeCount = relatedImages.filter((row) => ACTIVE_IMAGE_STATUSES.has(row.status ?? "")).length;
    if (activeCount === 0) return "failed";
  }

  const hasActiveImage = relatedImages.some((row) => ACTIVE_IMAGE_STATUSES.has(row.status ?? ""));
  if (hasActiveImage) return "generating";

  const hasPendingImageJob = jobs.some((job) => {
    if (!ACTIVE_JOB_STATUSES.has(job.status ?? "")) return false;

    if (job.job_type === "campaign_generate_images") {
      return completedImageCount < expectedImageCount;
    }

    if (job.job_type === "campaign_regenerate_image") {
      const payload = job.payload as Record<string, unknown> | null | undefined;
      return assetId !== null && payload?.asset_id === assetId;
    }

    return false;
  });

  if (hasPendingImageJob) return "generating";
  if (completedImageCount < expectedImageCount) return "generating";

  return baseStatus;
}
