// Canonical vocabulary for the Meta integration. Every edge function and every
// frontend caller MUST import these constants — never invent literal strings
// in-place. If Postgres CHECK constraints change, this file changes with them.

export const META_PLATFORMS = ["facebook_page", "instagram"] as const;
export type MetaPlatform = (typeof META_PLATFORMS)[number];

export const META_CREDENTIAL_KINDS = [
  "facebook_user",
  "facebook_page",
  "instagram_user",
] as const;
export type MetaCredentialKind = (typeof META_CREDENTIAL_KINDS)[number];

// meta_accounts.status
export const META_ACCOUNT_STATUSES = [
  "active",
  "permission_missing",
  "revoked",
  "disconnected",
] as const;
export type MetaAccountStatus = (typeof META_ACCOUNT_STATUSES)[number];

// meta_connections.status
export const META_CONNECTION_STATUSES = [
  "active",
  "reconnect_required",
  "revoked",
  "disconnected",
] as const;
export type MetaConnectionStatus = (typeof META_CONNECTION_STATUSES)[number];

// social_publish_attempts.outcome
export const PUBLISH_ATTEMPT_OUTCOMES = ["succeeded", "retry", "failed"] as const;
export type PublishAttemptOutcome = (typeof PUBLISH_ATTEMPT_OUTCOMES)[number];

// social_post_targets.status
export const SOCIAL_POST_TARGET_STATUSES = [
  "scheduled",
  "publishing",
  "published",
  "retry_wait",
  "failed",
  "cancelled",
] as const;
export type SocialPostTargetStatus = (typeof SOCIAL_POST_TARGET_STATUSES)[number];

// Human-readable platform labels used by notifications/logs.
export function platformLabel(p: string): string {
  switch (p) {
    case "facebook_page": return "Facebook";
    case "instagram": return "Instagram";
    default: return p;
  }
}
