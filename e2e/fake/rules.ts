// What the migrations say about the tables that the generated types cannot: defaults, constraints, foreign keys.
import type { Row, TableName } from "./schema";

type Defaults = { [T in TableName]?: { [C in keyof Row<T>]?: Row<T>[C] | (() => string) } };

const DAY = 24 * 60 * 60 * 1000;
export const daysFromNow = (days: number) => new Date(Date.now() + days * DAY).toISOString();
const now = () => daysFromNow(0);

/** `id`, `created_at` and `updated_at` are the same in every table, so they are not repeated here. */
export const defaults: Defaults = {
  activity_logs: { metadata: {} },
  ai_chat_attachments: { extraction_status: "pending", size_bytes: 0 },
  ai_chat_conversations: { title: "New chat" },
  ai_chat_message_images: { status: "queued" },
  ai_chat_messages: { content: "", generation_status: "completed", message_kind: "text" },
  ai_prompts: { is_active: true },
  app_settings: { value: {} },
  automation_jobs: { attempts: 0, max_attempts: 10, payload: {}, run_after: now, status: "queued" },
  avatar_files: { extraction_status: "pending", size_bytes: 0 },
  avatars: {
    buying_triggers: [],
    demographics: {},
    desires: [],
    objections: [],
    pain_points: [],
    psychographics: {},
    tone_preferences: {},
  },
  brand_kits: { banned_words: [], colors: [], fonts: {}, is_default: false },
  campaign_asset_images: { status: "queued", variation_index: 0 },
  campaign_asset_versions: { content: {} },
  campaign_assets: { content: {}, status: "queued", version_number: 1 },
  campaigns: {
    channel_mix: [],
    current_version_number: 1,
    generation_mode: "full",
    included_avatar_file_ids: [],
    included_team_file_ids: [],
    latest_zip_status: "not_ready",
    people_profile_access_status: "not_selected",
    status: "draft",
  },
  chat_conversations: { context_config: {}, title: "New Chat" },
  custom_assets: { images_status: "none", source: "chat_manual" },
  generation_logs: { level: "info", metadata: {} },
  meta_accounts: { can_publish: false, is_selected: false, status: "active", tasks: [] },
  meta_connections: { allow_team_admin_publishing: false, declined_scopes: [], granted_scopes: [], status: "active" },
  meta_data_deletion_requests: { requested_at: now, status: "pending" },
  notifications: { data: {}, read: false },
  people_profile_connections: { provider: "people_cloner", status: "connected" },
  people_profile_versions: { imported_at: now },
  people_profiles: { allow_output_retention: false, availability: "active" },
  product_files: { extraction_status: "pending", size_bytes: 0 },
  products: { benefits: [], description: "", key_features: [] },
  profiles: {
    notification_preferences: {
      campaign_complete: true,
      campaign_failed: true,
      team_asset_shared: true,
      team_invitation: true,
      team_member_avatar: true,
      team_member_campaign: true,
      weekly_summary: false,
    },
    role: "user",
  },
  social_post_targets: { attempt_count: 0, max_attempts: 5, next_attempt_at: now, status: "scheduled" },
  social_posts: { ai_generated: true, status: "draft" },
  standalone_asset_images: { status: "queued" },
  standalone_assets: { status: "completed", version_number: 1 },
  team_files: { extraction_status: "pending", size_bytes: 0 },
  team_invitations: { expires_at: () => daysFromNow(7), status: "pending", token: () => crypto.randomUUID() },
  team_members: { join_source: "invite", joined_at: now, role: "member", status: "active" },
  teams: { max_members: 10 },
};

export const unique: { [T in TableName]?: (keyof Row<T> & string)[][] } = {
  ai_chat_message_images: [["message_id", "variation_index"]],
  ai_chat_messages: [["conversation_id", "client_request_id"]],
  ai_prompts: [["prompt_key"]],
  app_settings: [["key"]],
  asset_shares: [["shared_with", "resource_type", "resource_id"]],
  automation_jobs: [["job_type", "idempotency_key"]],
  campaign_asset_images: [["campaign_asset_id", "variation_index"]],
  meta_accounts: [["connection_id", "platform", "external_account_id"]],
  meta_data_deletion_requests: [["confirmation_code_hash"]],
  people_profile_connections: [["team_id"]],
  people_profile_files: [["people_profile_version_id", "filename"]],
  people_profile_versions: [["people_profile_id", "version"]],
  people_profiles: [["connection_id", "external_person_id"]],
  social_post_targets: [["idempotency_key"]],
  standalone_asset_images: [["standalone_asset_id", "variation_index"]],
  standalone_asset_versions: [["standalone_asset_id", "version_number"]],
  standalone_assets: [["source_message_id"]],
  team_invitations: [["token"]],
  team_members: [["team_id", "user_id"]],
};

const jobStatuses = ["queued", "running", "succeeded", "failed", "dead_letter"];
const extractionStatuses = ["pending", "complete", "failed", "unsupported"];
const generationStatuses = ["queued", "generating", "completed", "failed"];
const platforms = ["facebook_page", "instagram"];

/** The values a CHECK allows. */
export const allowed: { [T in TableName]?: { [C in keyof Row<T>]?: string[] } } = {
  ai_chat_attachments: { extraction_status: extractionStatuses },
  ai_chat_message_images: { status: generationStatuses },
  ai_chat_messages: {
    generation_status: ["pending", "generating", "completed", "failed"],
    message_kind: ["text", "asset"],
    role: ["user", "assistant", "system"],
  },
  asset_shares: { resource_type: ["avatar", "campaign"] },
  automation_jobs: { status: jobStatuses },
  avatar_files: { extraction_status: extractionStatuses },
  campaign_assets: { status: generationStatuses },
  campaigns: {
    generation_mode: ["full", "partial"],
    latest_zip_status: ["not_ready", "building", "ready", "failed"],
    people_profile_access_status: ["not_selected", "active", "revoked"],
    status: ["draft", "queued", "generating", "completed", "failed", "archived"],
  },
  generation_logs: { level: ["info", "warning", "error"] },
  meta_accounts: { platform: platforms, status: ["active", "permission_missing", "revoked", "disconnected"] },
  meta_connections: { status: ["active", "reconnect_required", "revoked", "disconnected"] },
  people_profiles: { availability: ["active", "revoked", "deleted", "error"] },
  product_files: { extraction_status: extractionStatuses },
  profiles: { role: ["admin", "user"] },
  social_post_targets: {
    platform: platforms,
    status: ["scheduled", "publishing", "published", "retry_wait", "failed", "cancelled"],
  },
  social_posts: {
    status: ["draft", "scheduled", "publishing", "partially_published", "published", "failed", "cancelled"],
  },
  standalone_asset_images: { status: generationStatuses },
  standalone_assets: { status: ["completed", "failed"] },
  team_files: { extraction_status: extractionStatuses },
  team_invitations: { status: ["pending", "accepted", "cancelled", "expired"] },
  team_members: { role: ["member", "admin"], status: ["active", "removed"] },
};

/** Nullable columns whose row goes with the one it refers to. Other nullable ones become null, and the rest cascade. */
export const cascades: Partial<Record<TableName, string[]>> = {
  avatar_folders: ["parent_id"],
  meta_connections: ["team_id"],
  product_folders: ["parent_id"],
  social_posts: ["team_id"],
};

/** Columns that keep the row they refer to from being deleted. */
export const restricts: Partial<Record<TableName, string[]>> = {
  ai_prompts: ["updated_by"],
  people_profile_connections: ["created_by"],
  social_post_targets: ["meta_account_id"],
};

/** The tables whose changes realtime sends. */
export const published: ReadonlySet<string> = new Set<TableName>([
  "automation_jobs",
  "campaign_asset_images",
  "campaign_asset_versions",
  "campaign_assets",
  "campaigns",
  "chat_messages",
  "generation_logs",
  "notifications",
]);

export const buckets: ReadonlyMap<string, { public: boolean }> = new Map([
  ["ai-chat-files", { public: false }],
  ["avatar-files", { public: false }],
  ["brand-assets", { public: false }],
  ["campaign-assets", { public: false }],
  ["campaign-inputs", { public: false }],
  ["campaign-zips", { public: false }],
  ["product-files", { public: false }],
  ["profile-media", { public: true }],
  ["team-files", { public: false }],
]);
