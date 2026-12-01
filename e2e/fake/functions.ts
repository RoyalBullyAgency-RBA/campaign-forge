// The edge functions the app calls: what each one's code checks, writes and returns, without the services it uses.
import { createHash } from "node:crypto";
import type { FakeAuth } from "./auth";
import type { FakeDatabase } from "./database";
import { UnknownRequest } from "./errors";
import { json, readObject, text, type FakeRequest, type FakeResponse } from "./http";
import { commitVersion } from "./rpc";
import { daysFromNow } from "./rules";
import { isTable, type Json, type Row } from "./schema";
import type { FakeStorage } from "./storage";

/** What the AI and the other outside services answer. A test may change any of it. */
export interface Answers {
  sample: Record<"avatar" | "product" | "campaign", Record<string, Json>>;
  formGuide: { message: string; suggestions: { field: string; label: string; value: Json }[] };
  testPrompt: string;
  /** The custom asset of campaign chat, or null when the AI's answer is no use. */
  customAsset: { title: string; custom_type_label: string; summary: string; items: Json[] } | null;
  chat: { text: string } | { assetType: string; content: Record<string, Json>; text: string; imagePrompts: string[] };
  regenerated: { content: Record<string, Json>; text: string };
  /** Whom People Cloner lists, or null when it rejects the token. */
  people: { name: string; files: Record<string, string> }[] | null;
}

export interface Services {
  db: FakeDatabase;
  auth: FakeAuth;
  storage: FakeStorage;
  answers: Answers;
}

export const defaultAnswers = (): Answers => ({
  sample: {
    avatar: { name: "Sample Sam", industry: "Hospitality", pain_points: ["Empty tables"] },
    product: { name: "Sample Suite", description: "Books tables.", key_features: ["Calendar"] },
    campaign: { name: "Sample Season", objective: "Fill every table", notes: "Be warm" },
  },
  formGuide: { message: "Tell me more.", suggestions: [] },
  testPrompt: "A tested answer",
  customAsset: {
    title: "Welcome FAQ",
    custom_type_label: "FAQ",
    summary: "Answers to first questions",
    items: [
      {
        index: 1,
        kind: "text",
        item_title: "Opening hours",
        text_content: { format: "markdown", body: "We open at nine." },
        image: null,
        notes: null,
      },
    ],
  },
  chat: { text: "Hello from the assistant" },
  regenerated: { content: { title: "Regenerated", headline: "A new headline" }, text: "A new headline" },
  people: [],
});

interface Call extends Services {
  body: Record<string, unknown>;
  request: FakeRequest;
  caller: string;
}

type Handler = (call: Call) => FakeResponse;

const error = (message: string, status = 400) => json({ error: message }, status);
const PIN_REVOKED =
  "The People Profile selected for this campaign is no longer available. Reconnect or choose another before generating.";

const assetTitles: Record<string, string> = {
  campaign_brief: "Campaign Brief",
  ad_copy: "Ad Copy",
  social_captions: "Social Media Captions",
  email_copy: "Email Copy",
  landing_page_copy: "Landing Page Copy",
  blog_post: "Blog Post",
  image_prompts: "Image Prompts",
  banner_graphics: "Banner Graphics",
  video_script: "Video Script",
  offer_variations: "Offer Variations",
  cta_variations: "CTA Variations",
  metadata: "Campaign Metadata",
};

const isRecord = (value: unknown): value is Record<string, Json> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((one) => typeof one === "string") : [];
const events = (...payloads: unknown[]) => payloads.map((payload) => `data: ${JSON.stringify(payload)}\n\n`).join("");

function eventStream(body: string, headers: Record<string, string> = {}): FakeResponse {
  return { status: 200, headers: { "content-type": "text/event-stream", ...headers }, body };
}

function managesTeam(db: FakeDatabase, team: Row<"teams">, userId: string): boolean {
  if (team.owner_id === userId) return true;
  const admin = { team_id: team.id, user_id: userId, status: "active", role: "admin" };
  return db.find("team_members", admin) !== undefined;
}

const activeMembers = (db: FakeDatabase, team: Row<"teams">) =>
  db.rows("team_members", { team_id: team.id, status: "active" }).length;

const inviteUrl = (request: FakeRequest, token: string) =>
  `${request.headers["origin"] ?? ""}/accept-invite?token=${token}`;

function peopleStatus(db: FakeDatabase, teamId: string, extra: Record<string, unknown> = {}): FakeResponse {
  const connection = db.find("people_profile_connections", { team_id: teamId });
  if (connection === undefined) return json({ connected: false, connection: null });
  const { id, provider, status, token_prefix, last_synced_at, last_checked_at, last_error_code } = connection;
  const { team_id, created_at, updated_at } = connection;
  const profiles = db.rows("people_profiles", { connection_id: connection.id });
  return json({
    connected: status !== "disconnected",
    connection: {
      id,
      team_id,
      provider,
      status,
      token_prefix,
      last_synced_at,
      last_checked_at,
      last_error_code,
      created_at,
      updated_at,
    },
    profile_count: profiles.length,
    active_profile_count: profiles.filter(({ availability }) => availability === "active").length,
    ...extra,
  });
}

/** Imports whom People Cloner lists, as the sync does. */
function syncPeople({ db, answers }: Call, connection: Row<"people_profile_connections">): Record<string, unknown> {
  const people = answers.people ?? [];
  for (const { name, files } of people) {
    const known = db.find("people_profiles", { connection_id: connection.id, display_name: name });
    const profile =
      known ??
      db.insert("people_profiles", {
        connection_id: connection.id,
        team_id: connection.team_id,
        display_name: name,
        external_person_id: crypto.randomUUID(),
      });
    const last = db.rows("people_profile_versions", { people_profile_id: profile.id }).length;
    if (known !== undefined && last > 0) continue;
    const version = db.insert("people_profile_versions", {
      people_profile_id: profile.id,
      external_profile_id: crypto.randomUUID(),
      version: last + 1,
      schema_version: 1,
      published_at: db.now(),
    });
    for (const [filename, content] of Object.entries(files)) {
      const content_sha256 = createHash("sha256").update(content).digest("hex");
      db.insert("people_profile_files", { people_profile_version_id: version.id, filename, content, content_sha256 });
    }
    const patch = { current_version_id: version.id, last_seen_at: db.now(), availability: "active" };
    db.update("people_profiles", { id: profile.id }, patch);
  }
  db.update("people_profile_connections", { id: connection.id }, { last_synced_at: db.now(), status: "connected" });
  return { imported: people.length };
}

function peopleClonerConnection(call: Call): FakeResponse {
  const { db, body, caller, answers } = call;
  const action = text(body["action"]) ?? "";
  const team = db.find("teams", { id: text(body["team_id"]) ?? "" });
  if (team === undefined) return error("team_id required");
  const member = db.find("team_members", { team_id: team.id, user_id: caller, status: "active" });
  if (team.owner_id !== caller && member === undefined) return error("Not authorized for this team", 403);
  if (action === "status") return peopleStatus(db, team.id);
  if (!managesTeam(db, team, caller)) {
    return error("Only the team owner or an admin can manage this connection", 403);
  }
  const existing = db.find("people_profile_connections", { team_id: team.id });
  if (action === "connect" || action === "rotate") {
    const credential = text(body["credential"])?.trim() ?? "";
    if (!credential.startsWith("pc_live_")) return error("That does not look like a People Cloner token.");
    if (answers.people === null) return error("People Cloner rejected that token.");
    const token_prefix = credential.slice(0, 12);
    const patch = { status: "connected", token_prefix, last_error_code: null };
    const connection =
      existing === undefined
        ? db.insert("people_profile_connections", { team_id: team.id, created_by: caller, ...patch })
        : (db.update("people_profile_connections", { id: existing.id }, patch)[0] ?? existing);
    return peopleStatus(db, team.id, { sync: syncPeople(call, connection) });
  }
  if (existing === undefined) return error("No People Cloner connection for this team.", 404);
  if (action === "sync") {
    if (existing.status === "revoked") {
      return error("The stored token was rejected. Reconnect with a new token.", 409);
    }
    return peopleStatus(db, team.id, { sync: syncPeople(call, existing) });
  }
  if (action !== "disconnect") return error("Unknown action");
  const profiles = db.rows("people_profiles", { connection_id: existing.id });
  for (const profile of profiles) {
    for (const version of db.rows("people_profile_versions", { people_profile_id: profile.id })) {
      const pinned = { people_profile_version_id: version.id };
      db.update("campaigns", pinned, { people_profile_access_status: "revoked" });
      db.delete("people_profile_files", pinned);
    }
    db.update("people_profiles", { id: profile.id }, { availability: "revoked", current_version_id: null });
  }
  const gone = { status: "disconnected", token_prefix: null, last_error_code: null };
  db.update("people_profile_connections", { id: existing.id }, gone);
  return json({
    ok: true,
    people_marked_unavailable: profiles.length,
    upstream_revoked: false,
    notice:
      "The stored token and all synchronized profile files were deleted here. Revoke the token in People Cloner's Integrations page to disable it completely.",
  });
}

function enqueueGeneration({ db, body, caller }: Call): FakeResponse {
  const campaign = db.find("campaigns", { id: text(body["campaign_id"]) ?? "" });
  if (campaign === undefined) return error("Campaign not found", 404);
  if (campaign.people_profile_access_status === "revoked") return error(PIN_REVOKED, 409);
  const version_number = campaign.current_version_number;
  const campaign_id = campaign.id;
  const idempotency_key = `campaign_generate_full:${campaign_id}:v${String(version_number)}`;
  const running = db.find(
    "automation_jobs",
    (job) => job.idempotency_key === idempotency_key && ["queued", "running"].includes(job.status),
  );
  if (running !== undefined) return json({ message: "Generation already in progress", job_id: running.id });
  db.delete("automation_jobs", { idempotency_key });
  db.update("campaigns", { id: campaign_id }, { status: "queued" });
  db.delete(
    "campaign_assets",
    (asset) =>
      asset.campaign_id === campaign_id && asset.version_number === version_number && asset.status === "queued",
  );
  const channels = strings(campaign.channel_mix);
  const types = Object.keys(assetTitles).filter((type) => channels.includes(type));
  for (const asset_type of types) {
    db.insert("campaign_assets", { campaign_id, asset_type, title: assetTitles[asset_type] ?? "", version_number });
  }
  const job = db.insert("automation_jobs", {
    user_id: caller,
    campaign_id,
    job_type: "campaign_generate_full",
    idempotency_key,
    payload: { campaign_id, version_number, asset_types: types, channel_mix: channels },
  });
  db.insert("generation_logs", {
    user_id: caller,
    campaign_id,
    automation_job_id: job.id,
    event_type: "generation_enqueued",
    message: `Full campaign generation enqueued (v${String(version_number)})`,
  });
  db.insert("activity_logs", {
    actor_user_id: caller,
    entity_type: "campaign",
    entity_id: campaign_id,
    action: "generation_started",
    campaign_id,
  });
  return json({ message: "Generation enqueued", job_id: job.id });
}

function regenerateAsset({ db, body, caller }: Call): FakeResponse {
  const asset_type = text(body["asset_type"]);
  const campaign = db.find("campaigns", { id: text(body["campaign_id"]) ?? "" });
  if (asset_type === undefined) return error("campaign_id and asset_type required");
  if (campaign === undefined) return error("Campaign not found", 404);
  if (campaign.people_profile_access_status === "revoked") return error(PIN_REVOKED, 409);
  const campaign_id = campaign.id;
  const old = { campaign_id, asset_type, version_number: campaign.current_version_number };
  const asset = db.find("campaign_assets", old);
  const version_number = old.version_number + 1;
  db.update("campaigns", { id: campaign_id }, { current_version_number: version_number });
  const job = db.insert("automation_jobs", {
    user_id: caller,
    campaign_id,
    job_type: "campaign_regenerate_asset",
    idempotency_key: `campaign_regenerate_asset:${campaign_id}:${asset_type}:v${String(version_number)}:${String(Date.now())}`,
    payload: {
      campaign_id,
      asset_id: asset?.id ?? null,
      asset_type,
      version_number,
      asset_types: [asset_type],
      conversation_history: isRecord(asset?.content) ? (asset.content["conversation_history"] ?? null) : null,
      user_instructions: text(body["user_instructions"]) ?? null,
    },
  });
  db.update("campaign_assets", old, { status: "queued", text_content: null, content: {}, version_number });
  db.update("campaigns", { id: campaign_id }, { status: "generating" });
  db.insert("generation_logs", {
    user_id: caller,
    campaign_id,
    automation_job_id: job.id,
    event_type: "regenerate_enqueued",
    message: `Regeneration of ${asset_type} enqueued`,
  });
  return json({ message: "Regeneration enqueued", job_id: job.id });
}

function inviteMember({ db, body, caller, request }: Call): FakeResponse {
  const email = text(body["email"])?.trim().toLowerCase();
  const team = db.find("teams", { id: text(body["team_id"]) ?? "" });
  if (email === undefined) return error("team_id and email are required");
  if (team === undefined) return error("Team not found.", 404);
  if (!managesTeam(db, team, caller)) return error("Not authorized to invite to this team.", 403);
  if (activeMembers(db, team) >= team.max_members) return error("Team is full.");
  if (db.find("team_invitations", { team_id: team.id, email, status: "pending" }) !== undefined) {
    return error("An invitation to this email is already pending.");
  }
  const profile = db.find("profiles", { email });
  if (profile && db.find("team_members", { team_id: team.id, user_id: profile.id, status: "active" })) {
    return error("This person is already a member.");
  }
  const { token } = db.insert("team_invitations", { team_id: team.id, email, invited_by: caller });
  const inviter = db.one("profiles", { id: caller });
  if (profile !== undefined) {
    db.insert("notifications", {
      user_id: profile.id,
      type: "team_invitation",
      title: "Team Invitation",
      message: `${inviter.full_name ?? inviter.email} invited you to join ${team.name}`,
      data: { team_id: team.id, token },
    });
  }
  return json({ success: true, invite_url: inviteUrl(request, token), token });
}

function createInviteLink({ db, body, caller, request }: Call): FakeResponse {
  const team = db.find("teams", { id: text(body["team_id"]) ?? "" });
  if (team === undefined) return error("Team not found.", 404);
  if (!managesTeam(db, team, caller)) return error("Not authorized to create invite links for this team.", 403);
  const { token } =
    db
      .rows("team_invitations", { team_id: team.id, email: null, status: "pending" })
      .findLast(({ expires_at }) => Date.parse(expires_at) > Date.now()) ??
    db.insert("team_invitations", { team_id: team.id, email: null, invited_by: caller, expires_at: daysFromNow(30) });
  return json({ success: true, invite_url: inviteUrl(request, token), token });
}

function acceptInvitation({ db, body, caller }: Call): FakeResponse {
  const invitation = db.find("team_invitations", { token: text(body["token"]) ?? "" });
  if (invitation === undefined) return error("Invalid invitation link.", 404);
  if (invitation.status !== "pending") return error("Invitation already used or cancelled.");
  if (Date.parse(invitation.expires_at) < Date.now()) {
    db.update("team_invitations", { id: invitation.id }, { status: "expired" });
    return error("Invitation has expired.");
  }
  const profile = db.one("profiles", { id: caller });
  if (invitation.email !== null && invitation.email.toLowerCase() !== profile.email) {
    return error("This invitation was sent to a different email address.", 403);
  }
  const team = db.find("teams", { id: invitation.team_id });
  if (team === undefined) return error("Team no longer exists.", 404);
  if (activeMembers(db, team) >= team.max_members) return error("Team is now full.");
  const membership = { team_id: team.id, user_id: caller };
  if (db.find("team_members", membership) === undefined) {
    db.insert("team_members", { ...membership, invited_by: invitation.invited_by, status: "active" });
  }
  if (invitation.email !== null) db.update("team_invitations", { id: invitation.id }, { status: "accepted" });
  if (profile.active_team_id === null) db.update("profiles", { id: caller }, { active_team_id: team.id });
  db.insert("notifications", {
    user_id: team.owner_id,
    type: "member_joined",
    title: "New Team Member",
    message: `${profile.full_name ?? profile.email} accepted your invitation and joined ${team.name}`,
    data: { team_id: team.id, member_id: caller },
  });
  return json({ success: true, team_id: team.id, team_name: team.name });
}

function extractText({ db, body, caller, storage }: Call): FakeResponse {
  const bucketOf: Record<string, string> = {
    avatar_files: "avatar-files",
    team_files: "team-files",
    product_files: "product-files",
    ai_chat_attachments: "ai-chat-files",
  };
  const table = text(body["table"]) ?? "";
  const bucket = text(body["bucket"]) ?? "";
  if (bucketOf[table] !== bucket || !isTable(table)) return error("Invalid parameters");
  const row = db.values(table).find(({ id }) => id === body["file_id"]);
  if (row === undefined) return error("File not found or not authorized", 403);
  if ((row["uploaded_by"] ?? row["user_id"]) !== caller) return error("Not authorized", 403);
  if (row["file_path"] !== body["file_path"]) return error("Path mismatch");
  const file = storage.get(bucket, String(row["file_path"]));
  if (file === undefined) return error("Download failed", 500);
  const isText = file.contentType.startsWith("text/");
  const extracted = isText ? file.body.toString("utf8") : String(row["file_name"]);
  const status = isText ? "complete" : "unsupported";
  const patch = { extracted_text: extracted, extraction_status: status, extraction_error: null };
  db.updateValues(table, ({ id }) => id === row["id"], patch);
  return json({ success: true, status, length: extracted.length });
}

function schedulePost({ db, body, caller }: Call): FakeResponse {
  const image = db.find("campaign_asset_images", { id: text(body["campaign_asset_image_id"]) ?? "" });
  const caption = text(body["caption_snapshot"]);
  const scheduled_at = text(body["scheduled_at"]);
  const scheduled_timezone = text(body["scheduled_timezone"]);
  const destinations = Array.isArray(body["destinations"]) ? body["destinations"].filter(isRecord) : [];
  if (caption === undefined) return error("Caption is required");
  if (scheduled_at === undefined || scheduled_timezone === undefined) {
    return error("Missing scheduled_at or scheduled_timezone");
  }
  if (destinations.length === 0) return error("At least one destination is required");
  if (image === undefined) return error("Selected image not found", 404);
  if (image.status !== "completed" || image.file_path === null) return error("Selected image is not ready");
  // As the real function: every check comes before the first write.
  const accountIds = [...new Set(destinations.map(({ meta_account_id }) => meta_account_id))];
  const accounts = db.rows("meta_accounts", (row) => accountIds.includes(row.id));
  if (accounts.length !== accountIds.length) return error("One or more Meta accounts are not accessible", 403);
  const ineligible = accounts.find((account) => !account.can_publish || !account.is_selected || account.status !== "active");
  if (ineligible !== undefined) return error(`Account "${ineligible.account_name}" is not eligible for publishing`);
  const connectionIds = [...new Set(accounts.map(({ connection_id }) => connection_id))];
  if (connectionIds.length !== 1) return error("All destinations must share a single Meta connection");
  const connection = db.find("meta_connections", { id: connectionIds[0] ?? "" });
  if (connection === undefined) return error("Meta connection is not accessible", 403);
  if (connection.status !== "active") return error("Meta connection is not active — reconnect required");
  const team_id = text(body["team_id"]) ?? null;
  if (connection.team_id !== team_id) return error("Team/individual context does not match the Meta connection");
  if (accountIds.length !== destinations.length) return error("Duplicate destinations are not allowed");
  const post = db.insert("social_posts", {
    user_id: caller,
    team_id,
    campaign_id: text(body["campaign_id"]) ?? null,
    campaign_asset_id: text(body["campaign_asset_id"]) ?? null,
    campaign_asset_image_id: image.id,
    title: text(body["title"]) ?? null,
    caption_snapshot: caption,
    media_bucket: "campaign-assets",
    media_path: image.file_path,
    media_mime_type: "image/png",
    ai_generated: body["ai_generated"] === true,
    scheduled_at,
    scheduled_timezone,
    status: "scheduled",
    created_by: caller,
    updated_by: caller,
  });
  for (const account of accounts) {
    const destination = destinations.find(({ meta_account_id }) => meta_account_id === account.id);
    db.insert("social_post_targets", {
      social_post_id: post.id,
      meta_account_id: account.id,
      platform: account.platform,
      caption_override: text(destination?.["caption_override"]) ?? null,
      idempotency_key: crypto.randomUUID(),
      next_attempt_at: scheduled_at,
    });
  }
  db.insert("notifications", {
    user_id: caller,
    type: "social_post_scheduled",
    title: "Post scheduled",
    message: `Your post is scheduled for ${new Date(scheduled_at).toLocaleString("en-US", { timeZone: scheduled_timezone })} (${scheduled_timezone}).`,
    data: { social_post_id: post.id, campaign_id: post.campaign_id },
  });
  return json({ social_post_id: post.id, target_count: accounts.length });
}

function customChat({ db, body, caller, answers }: Call): FakeResponse {
  const message = text(body["message"]) ?? "";
  const campaign = db.find("campaigns", { id: text(body["campaign_id"]) ?? "" });
  if (campaign === undefined) return error("Forbidden: campaign not accessible", 403);
  const given = text(body["conversation_id"]);
  const existing = given === undefined ? undefined : db.find("chat_conversations", { id: given });
  if (given !== undefined && (existing?.user_id !== caller || existing.campaign_id !== campaign.id)) {
    return error("Forbidden: conversation not accessible", 403);
  }
  const conversation =
    existing ??
    db.insert("chat_conversations", { user_id: caller, campaign_id: campaign.id, title: message.slice(0, 80) });
  const conversation_id = conversation.id;
  // The real function names the conversation in a header it does not expose, so a browser never sees it.
  const headers = { "x-conversation-id": conversation_id };
  db.insert("chat_messages", { conversation_id, role: "user", content: message });
  if (campaign.people_profile_access_status === "revoked") return error(PIN_REVOKED, 409);
  const generating = { status: "generating" };
  if (answers.customAsset === null) {
    const content = "[failed: I couldn't generate that asset. Please try rephrasing.]";
    db.insert("chat_messages", { conversation_id, role: "assistant", content });
    const failed = {
      status: "failed",
      reason: "parse_error",
      message: "I couldn't produce that asset cleanly. Please rephrase.",
    };
    return eventStream(events(generating, failed), headers);
  }
  const reply = db.insert("chat_messages", { conversation_id, role: "assistant", content: "[asset]" });
  const { title, custom_type_label } = answers.customAsset;
  const asset = db.insert("custom_assets", {
    user_id: caller,
    campaign_id: campaign.id,
    conversation_id,
    chat_message_id: reply.id,
    title,
    custom_type_label,
    content: "",
    structured_content: { asset_type: "custom_asset", campaign_name: campaign.name, ...answers.customAsset },
    source: "chat_auto",
    images_status: "none",
  });
  const created = { id: asset.id, label: custom_type_label, chat_message_id: reply.id };
  return eventStream(events(generating, { custom_asset_created: created }), headers);
}

function aiChat({ db, body, caller, answers }: Call): FakeResponse {
  const message = text(body["message"]) ?? "";
  const given = text(body["conversation_id"]);
  const conversation =
    given === undefined
      ? db.insert("ai_chat_conversations", { user_id: caller, title: text(body["title"]) ?? "New chat" })
      : db.find("ai_chat_conversations", { id: given, user_id: caller });
  if (conversation === undefined) return error("Conversation not found", 404);
  const conversation_id = conversation.id;
  for (const id of strings(body["attachment_ids"])) {
    if (db.find("ai_chat_attachments", { id, conversation_id }) === undefined) {
      return error("One or more attachments do not belong to this conversation", 403);
    }
  }
  const picked = {
    selected_avatar_id: text(body["avatar_id"]),
    selected_product_id: text(body["product_id"]),
    selected_brand_kit_id: text(body["brand_kit_id"]),
  };
  db.update(
    "ai_chat_conversations",
    { id: conversation_id },
    Object.fromEntries(Object.entries(picked).filter(([, id]) => id !== undefined)),
  );
  const userMessage = db.insert("ai_chat_messages", {
    conversation_id,
    role: "user",
    content: message,
    client_request_id: text(body["client_request_id"]) ?? null,
  });
  const { chat } = answers;
  const isAsset = "assetType" in chat;
  const reply = db.insert("ai_chat_messages", {
    conversation_id,
    role: "assistant",
    message_kind: isAsset ? "asset" : "text",
    asset_type: isAsset ? chat.assetType : null,
    content: chat.text,
    structured_content: isAsset ? chat.content : null,
  });
  for (const [variation_index, prompt] of (isAsset ? chat.imagePrompts : []).entries()) {
    db.insert("ai_chat_message_images", { message_id: reply.id, variation_index, prompt });
  }
  const mode = isAsset ? "asset" : "text";
  const { id, message_kind, asset_type, content, structured_content, generation_status } = reply;
  return eventStream(
    events(
      {
        type: "meta",
        conversation_id,
        user_message_id: userMessage.id,
        assistant_message_id: id,
        mode,
        asset_type,
      },
      { type: "status", status: "generating" },
      isAsset ? { type: "status", status: "validating" } : { type: "delta", text: content },
      isAsset
        ? {
            type: "done",
            mode,
            images_queued: chat.imagePrompts.length,
            message: { id, message_kind, asset_type, content, structured_content, generation_status },
          }
        : { type: "done", mode, message: { id, message_kind, content, generation_status } },
    ),
  );
}

const finishedImage = (storage: FakeStorage, file_path: string) => {
  storage.add("ai-chat-files", file_path);
  return { status: "completed", file_path, mime_type: "image/png", width: 1024, height: 1024, error_message: null };
};

function chatImages({ db, body, caller, storage }: Call): FakeResponse {
  const message = db.find("ai_chat_messages", { id: text(body["message_id"]) ?? "" });
  if (message === undefined) return error("Message not found", 404);
  const wanted = db.rows(
    "ai_chat_message_images",
    (image) => image.message_id === message.id && image.status !== "completed",
  );
  for (const { id, variation_index } of wanted) {
    const path = `${caller}/images/${message.id}/v${String(variation_index)}.png`;
    db.update("ai_chat_message_images", { id }, finishedImage(storage, path));
  }
  return json({ ok: true, processed: wanted.length, success: wanted.length, failure: 0 });
}

function standaloneImages({ db, body, caller, storage }: Call): FakeResponse {
  const asset = db.find("standalone_assets", { id: text(body["standalone_asset_id"]) ?? "", user_id: caller });
  if (asset === undefined) return error("Asset not found", 404);
  const only = body["only_index"];
  const wanted = db.rows(
    "standalone_asset_images",
    (image) =>
      image.standalone_asset_id === asset.id &&
      (only === undefined ? image.status !== "completed" : image.variation_index === only),
  );
  for (const { id, variation_index } of wanted) {
    const path = `${caller}/standalone-assets/${asset.id}/v${String(variation_index)}.png`;
    db.update("standalone_asset_images", { id }, finishedImage(storage, path));
  }
  return json({ ok: true, processed: wanted.length, success: wanted.length, failure: 0 });
}

function customAssetImages({ db, body, caller }: Call): FakeResponse {
  const asset = db.find("custom_assets", { id: text(body["custom_asset_id"]) ?? "" });
  if (asset === undefined) return error("custom_asset_id required");
  if (asset.user_id !== caller) return error("Forbidden", 403);
  db.update("custom_assets", { id: asset.id }, { images_status: "ready" });
  return json({ ok: true, status: "ready", success: 1, failure: 0 });
}

function regenerateStandalone({ db, body, caller, answers }: Call): FakeResponse {
  const asset = db.find("standalone_assets", { id: text(body["asset_id"]) ?? "", user_id: caller });
  if (asset === undefined) return error("Asset not found", 404);
  const { content, text: textContent } = answers.regenerated;
  const { version_number } = commitVersion(db, asset.id, content, textContent, caller, "regenerated");
  return json({ ok: true, asset_id: asset.id, version_number, images_queued: 0 });
}

function deleteStandalone({ db, body, caller, storage }: Call): FakeResponse {
  const asset = db.find("standalone_assets", { id: text(body["asset_id"]) ?? "", user_id: caller });
  if (asset === undefined) return error("Asset not found", 404);
  const images = db.rows("standalone_asset_images", { standalone_asset_id: asset.id });
  const paths = images.flatMap(({ file_path }) => (file_path?.startsWith(`${caller}/`) === true ? [file_path] : []));
  storage.remove("ai-chat-files", paths);
  db.delete("standalone_assets", { id: asset.id });
  return json({ ok: true, asset_id: asset.id, images_removed: paths.length });
}

function deleteAvatar({ db, body, caller, storage }: Call): FakeResponse {
  const avatar = db.find("avatars", { id: text(body["avatar_id"]) ?? "" });
  if (avatar === undefined) return error("Avatar not found", 404);
  if (avatar.user_id !== caller && db.one("profiles", { id: caller }).role !== "admin") return error("Forbidden", 403);
  const paths = db.rows("avatar_files", { avatar_id: avatar.id }).map(({ file_path }) => file_path);
  storage.remove("avatar-files", paths);
  db.delete("avatars", { id: avatar.id });
  return json({ success: true, deleted_file_count: paths.length });
}

function metaConnection({ db, body, caller }: Call): Row<"meta_connections"> | FakeResponse {
  const connection = db.find("meta_connections", { id: text(body["connection_id"]) ?? "" });
  if (connection === undefined) return error("Not found", 404);
  const team = connection.team_id === null ? undefined : db.find("teams", { id: connection.team_id });
  if ((team?.owner_id ?? connection.user_id) !== caller) return error("Forbidden", 403);
  return connection;
}

function selectAccounts(call: Call): FakeResponse {
  const { db, body } = call;
  const connection = metaConnection(call);
  if (!("id" in connection)) return connection;
  if (typeof body["allow_team_admin_publishing"] === "boolean" && connection.team_id !== null) {
    const patch = { allow_team_admin_publishing: body["allow_team_admin_publishing"] };
    db.update("meta_connections", { id: connection.id }, patch);
  }
  for (const selection of Array.isArray(body["selections"]) ? body["selections"].filter(isRecord) : []) {
    const account = db.find(
      "meta_accounts",
      (row) => row.connection_id === connection.id && row.id === selection["account_id"],
    );
    if (account === undefined) continue;
    const is_selected = selection["is_selected"] === true;
    if (is_selected && (!account.can_publish || account.status !== "active")) {
      return error("Cannot select an account without publish capability");
    }
    db.update("meta_accounts", { id: account.id }, { is_selected });
  }
  return json({ ok: true });
}

function refreshMeta(call: Call): FakeResponse {
  const connection = metaConnection(call);
  if (!("id" in connection)) return connection;
  const patch = { status: "active", last_validated_at: call.db.now() };
  call.db.update("meta_connections", { id: connection.id }, patch);
  return json({ ok: true, reconnect_required: false });
}

function disconnectMeta(call: Call): FakeResponse {
  const { db } = call;
  const connection = metaConnection(call);
  if (!("id" in connection)) return connection;
  const accounts = db.rows("meta_accounts", { connection_id: connection.id }).map(({ id }) => id);
  db.update(
    "social_post_targets",
    (target) =>
      accounts.includes(target.meta_account_id) && ["scheduled", "retry_wait", "publishing"].includes(target.status),
    { status: "cancelled", locked_at: null, locked_by: null },
  );
  const revoked = { status: "revoked", can_publish: false, is_selected: false, last_validated_at: db.now() };
  db.update("meta_accounts", { connection_id: connection.id }, revoked);
  const gone = { granted_scopes: [], declined_scopes: [], token_expires_at: null, disconnected_at: db.now() };
  db.update("meta_connections", { id: connection.id }, { status: "disconnected", ...gone });
  return json({ ok: true, upstream_revoked: true });
}

function startMetaOauth({ db, body, caller }: Call): FakeResponse {
  const teamId = text(body["team_id"]);
  if (teamId !== undefined && db.find("teams", { id: teamId, owner_id: caller }) === undefined) {
    return error("Only the team owner can connect Meta for a team workspace", 403);
  }
  return json({ authorization_url: "https://www.facebook.com/v23.0/dialog/oauth?client_id=fake&state=fake" });
}

function testPrompt({ db, body, caller, answers }: Call): FakeResponse {
  if (db.one("profiles", { id: caller }).role !== "admin") return error("Forbidden — admin only", 403);
  if (text(body["user_prompt"]) === undefined) return error("user_prompt is required");
  return json({ output: answers.testPrompt, model: "google/gemini-2.5-flash" });
}

function sampleData({ body, answers }: Call): FakeResponse {
  const { type } = body;
  if (type !== "avatar" && type !== "product" && type !== "campaign") {
    return error("Invalid type. Use: avatar, product, or campaign");
  }
  return json({ data: answers.sample[type] });
}

const handlers: Record<string, Handler> = {
  "accept-team-invitation": acceptInvitation,
  "ai-chat": aiChat,
  "ai-form-guide": ({ answers }) => json({ ...answers.formGuide, welcomeMessage: "Welcome" }),
  "create-team-invite-link": createInviteLink,
  "custom-chat": customChat,
  "delete-account"({ auth, caller }) {
    auth.removeAccount(caller);
    return json({ success: true });
  },
  "delete-avatar": deleteAvatar,
  "delete-standalone-asset": deleteStandalone,
  "enqueue-campaign-generation": enqueueGeneration,
  "extract-file-text": extractText,
  "generate-ai-chat-images": chatImages,
  "generate-custom-asset-images": customAssetImages,
  "generate-sample-data": sampleData,
  "generate-standalone-asset-images": standaloneImages,
  "invite-team-member": inviteMember,
  "kick-worker": () => json({ ok: true }),
  "meta-connection-refresh": refreshMeta,
  "meta-disconnect": disconnectMeta,
  "meta-oauth-start": startMetaOauth,
  "meta-select-accounts": selectAccounts,
  "people-cloner-connection": peopleClonerConnection,
  "regenerate-campaign-asset": regenerateAsset,
  "regenerate-standalone-asset": regenerateStandalone,
  "social-schedule-post": schedulePost,
  "test-prompt": testPrompt,
};

/** `meta-deletion-status`, the one function anyone may call. */
function deletionStatus(db: FakeDatabase, request: FakeRequest): FakeResponse {
  const code = request.url.searchParams.get("code") ?? "";
  if (!/^[a-f0-9]{16,128}$/i.test(code)) return error("Not found", 404);
  const confirmation_code_hash = createHash("sha256").update(code).digest("hex");
  const found = db.find("meta_data_deletion_requests", { confirmation_code_hash });
  if (found === undefined) return error("Not found", 404);
  const { status, requested_at, completed_at } = found;
  return json({ confirmation_code: code, status, requested_at, completed_at });
}

export function edgeFunction(
  services: Services,
  name: string,
  request: FakeRequest,
  caller: string | null,
): FakeResponse {
  const { db } = services;
  if (name === "meta-deletion-status" && request.method === "GET") return deletionStatus(db, request);
  const handler = handlers[name];
  if (handler === undefined || request.method !== "POST")
    throw new UnknownRequest(`${request.method} edge function ${name}`);
  if (caller === null) throw new UnknownRequest(`edge function ${name}, signed out`);
  // A function writes with the service role, and not as the user.
  return db.transaction(() => handler({ ...services, body: readObject(request), request, caller }));
}
