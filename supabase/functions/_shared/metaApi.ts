// Thin typed Meta Graph API wrapper. Never logs Authorization headers, tokens, or raw upstream bodies.

import { getMetaConfig, graphUrl, type MetaConfig } from "./metaConfig.ts";

const DEFAULT_TIMEOUT_MS = 15000;

export interface MetaApiOptions {
  method?: "GET" | "POST" | "DELETE";
  accessToken?: string;
  body?: URLSearchParams | Record<string, string>;
  timeoutMs?: number;
  query?: Record<string, string>;
}

export interface MetaApiResult<T> {
  ok: boolean;
  status: number;
  data?: T;
  errorCode?: string;
  errorSubcode?: string;
  errorTypeMessage?: string;
  rateLimitUsage?: string;
}

export async function metaFetch<T = unknown>(
  path: string,
  opts: MetaApiOptions = {},
  cfg?: MetaConfig,
): Promise<MetaApiResult<T>> {
  const config = cfg ?? getMetaConfig();
  const method = opts.method ?? "GET";
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);

  const url = new URL(graphUrl(config, path));
  if (opts.query) {
    for (const [k, v] of Object.entries(opts.query)) url.searchParams.set(k, v);
  }

  const headers: Record<string, string> = { Accept: "application/json" };
  if (opts.accessToken) headers.Authorization = `Bearer ${opts.accessToken}`;

  let body: BodyInit | undefined;
  if (opts.body) {
    if (opts.body instanceof URLSearchParams) {
      body = opts.body;
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    } else {
      const params = new URLSearchParams();
      for (const [k, v] of Object.entries(opts.body)) params.set(k, v);
      body = params;
      headers["Content-Type"] = "application/x-www-form-urlencoded";
    }
  }

  try {
    const res = await fetch(url.toString(), { method, headers, body, signal: controller.signal });
    const rateLimitUsage = res.headers.get("x-app-usage") ?? undefined;
    const text = await res.text();
    let parsed: unknown = undefined;
    try {
      parsed = text ? JSON.parse(text) : undefined;
    } catch {
      parsed = undefined;
    }

    if (!res.ok) {
      const errObj = (parsed as { error?: { code?: number; error_subcode?: number; type?: string; message?: string } } | undefined)?.error;
      // Only surface Meta's own "error.type/message" fields; never the raw HTML/body.
      return {
        ok: false,
        status: res.status,
        errorCode: errObj?.code !== undefined ? String(errObj.code) : undefined,
        errorSubcode: errObj?.error_subcode !== undefined ? String(errObj.error_subcode) : undefined,
        errorTypeMessage: errObj?.type && errObj?.message
          ? `${errObj.type}: ${errObj.message}`
          : (errObj?.message || `HTTP ${res.status}`),
        rateLimitUsage,
      };
    }

    return { ok: true, status: res.status, data: parsed as T, rateLimitUsage };
  } catch (e) {
    return {
      ok: false,
      status: 0,
      errorTypeMessage: e instanceof Error && e.name === "AbortError"
        ? "Meta API request timed out"
        : "Meta API request failed",
    };
  } finally {
    clearTimeout(timeout);
  }
}

// ---- Typed helpers used by the OAuth flow ----

export interface MetaTokenResponse {
  access_token: string;
  token_type?: string;
  expires_in?: number;
}

export async function exchangeCodeForToken(cfg: MetaConfig, code: string): Promise<MetaApiResult<MetaTokenResponse>> {
  return await metaFetch<MetaTokenResponse>("/oauth/access_token", {
    method: "GET",
    query: {
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      redirect_uri: cfg.redirectUri,
      code,
    },
  }, cfg);
}

export async function exchangeForLongLivedUserToken(cfg: MetaConfig, shortToken: string): Promise<MetaApiResult<MetaTokenResponse>> {
  return await metaFetch<MetaTokenResponse>("/oauth/access_token", {
    method: "GET",
    query: {
      grant_type: "fb_exchange_token",
      client_id: cfg.appId,
      client_secret: cfg.appSecret,
      fb_exchange_token: shortToken,
    },
  }, cfg);
}

export interface MetaMe {
  id: string;
  name?: string;
}

export async function fetchMe(cfg: MetaConfig, token: string): Promise<MetaApiResult<MetaMe>> {
  return await metaFetch<MetaMe>("/me", { accessToken: token, query: { fields: "id,name" } }, cfg);
}

export interface MetaPermission { permission: string; status: string }
export interface MetaPermissionsResponse { data: MetaPermission[] }

export async function fetchPermissions(cfg: MetaConfig, token: string): Promise<MetaApiResult<MetaPermissionsResponse>> {
  return await metaFetch<MetaPermissionsResponse>("/me/permissions", { accessToken: token }, cfg);
}

export interface MetaPage {
  id: string;
  name: string;
  access_token: string;
  tasks?: string[];
  instagram_business_account?: { id: string };
  picture?: { data?: { url?: string } };
}
export interface MetaAccountsResponse { data: MetaPage[]; paging?: unknown }

export async function fetchAccounts(cfg: MetaConfig, token: string): Promise<MetaApiResult<MetaAccountsResponse>> {
  return await metaFetch<MetaAccountsResponse>("/me/accounts", {
    accessToken: token,
    query: {
      fields: "id,name,access_token,tasks,instagram_business_account,picture{url}",
      limit: "100",
    },
  }, cfg);
}

export interface MetaIgAccount {
  id: string;
  username?: string;
  name?: string;
  profile_picture_url?: string;
}

export async function fetchInstagramAccount(cfg: MetaConfig, igUserId: string, pageToken: string): Promise<MetaApiResult<MetaIgAccount>> {
  return await metaFetch<MetaIgAccount>(`/${igUserId}`, {
    accessToken: pageToken,
    query: { fields: "id,username,name,profile_picture_url" },
  }, cfg);
}

export async function revokePermissions(cfg: MetaConfig, metaUserId: string, token: string): Promise<MetaApiResult<{ success: boolean }>> {
  return await metaFetch<{ success: boolean }>(`/${metaUserId}/permissions`, {
    method: "DELETE",
    accessToken: token,
  }, cfg);
}

// Content-publish task strings that Meta currently returns for Page users allowed to publish.
const PUBLISH_TASK_STRINGS = new Set(["CREATE_CONTENT", "MANAGE", "MODERATE"]);

export function pageHasPublishTask(tasks: string[] | undefined): boolean {
  if (!tasks || tasks.length === 0) return false;
  return tasks.some((t) => PUBLISH_TASK_STRINGS.has(t.toUpperCase()));
}
