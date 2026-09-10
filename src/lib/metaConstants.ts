// Canonical vocabulary for the Meta integration on the frontend.
// Mirrors supabase/functions/_shared/metaConstants.ts. Must never diverge.

export const META_PLATFORMS = ["facebook_page", "instagram"] as const;
export type MetaPlatform = (typeof META_PLATFORMS)[number];

export const META_ACCOUNT_STATUSES = [
  "active",
  "permission_missing",
  "revoked",
  "disconnected",
] as const;
export type MetaAccountStatus = (typeof META_ACCOUNT_STATUSES)[number];

export const META_CONNECTION_STATUSES = [
  "active",
  "reconnect_required",
  "revoked",
  "disconnected",
] as const;
export type MetaConnectionStatus = (typeof META_CONNECTION_STATUSES)[number];

export const REQUIRED_META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
] as const;

export function platformLabel(p: string): string {
  switch (p) {
    case "facebook_page": return "Facebook";
    case "instagram": return "Instagram";
    default: return p;
  }
}

export function isInstagram(p: string | undefined | null): boolean {
  return p === "instagram";
}

export function isFacebookPage(p: string | undefined | null): boolean {
  return p === "facebook_page";
}
