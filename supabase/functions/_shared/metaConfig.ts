// Shared Meta configuration helpers.
// All values come from environment secrets; never hardcode secrets here.

export const REQUIRED_META_SCOPES = [
  "pages_show_list",
  "pages_read_engagement",
  "pages_manage_posts",
  "instagram_basic",
  "instagram_content_publish",
] as const;

export type MetaScope = (typeof REQUIRED_META_SCOPES)[number];

export interface MetaConfig {
  appId: string;
  appSecret: string;
  apiVersion: string;
  redirectUri: string;
  appUrl: string;
  encryptionKeyB64: string;
  loginConfigId: string | null;
}

export function getMetaConfig(): MetaConfig {
  const appId = Deno.env.get("META_APP_ID") ?? "";
  const appSecret = Deno.env.get("META_APP_SECRET") ?? "";
  const apiVersion = Deno.env.get("META_GRAPH_API_VERSION") ?? "v21.0";
  const redirectUri = Deno.env.get("META_OAUTH_REDIRECT_URI") ?? "";
  const appUrl = Deno.env.get("APP_URL") ?? "";
  const encryptionKeyB64 = Deno.env.get("META_TOKEN_ENCRYPTION_KEY") ?? "";
  // Optional — only set when the app uses Facebook Login for Business "Use Case"
  // configurations. See docs/META_APP_CONFIGURATION.md §10.
  const loginConfigId = Deno.env.get("META_LOGIN_CONFIG_ID") || null;

  const missing: string[] = [];
  if (!appId) missing.push("META_APP_ID");
  if (!appSecret) missing.push("META_APP_SECRET");
  if (!redirectUri) missing.push("META_OAUTH_REDIRECT_URI");
  if (!appUrl) missing.push("APP_URL");
  if (!encryptionKeyB64) missing.push("META_TOKEN_ENCRYPTION_KEY");
  if (missing.length > 0) {
    throw new Error(`Meta configuration missing: ${missing.join(", ")}`);
  }

  return { appId, appSecret, apiVersion, redirectUri, appUrl, encryptionKeyB64, loginConfigId };
}

export function graphUrl(cfg: MetaConfig, path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  return `https://graph.facebook.com/${cfg.apiVersion}${clean}`;
}

export function oauthAuthorizeUrl(cfg: MetaConfig, state: string): string {
  const params = new URLSearchParams({
    client_id: cfg.appId,
    redirect_uri: cfg.redirectUri,
    state,
    response_type: "code",
  });
  if (cfg.loginConfigId) {
    // Business Login Use Case: scopes are defined inside the Meta config.
    params.set("config_id", cfg.loginConfigId);
  } else {
    // Classic OAuth: request explicit scopes and allow re-request of denied ones.
    params.set("scope", REQUIRED_META_SCOPES.join(","));
    params.set("auth_type", "rerequest");
  }
  return `https://www.facebook.com/${cfg.apiVersion}/dialog/oauth?${params.toString()}`;
}

// Allowlist for redirect return paths after callback (relative URLs only).
const ALLOWED_RETURN_PATHS = new Set<string>([
  "/settings",
  "/settings/integrations",
]);

export function sanitizeReturnPath(input: unknown): string {
  if (typeof input !== "string") return "/settings";
  if (!input.startsWith("/")) return "/settings";
  if (input.includes("//") || input.includes("..")) return "/settings";
  // Strip any query/hash before matching.
  const bare = input.split("?")[0].split("#")[0];
  return ALLOWED_RETURN_PATHS.has(bare) ? input : "/settings";
}
