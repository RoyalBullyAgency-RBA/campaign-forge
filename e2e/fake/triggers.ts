// The triggers in the migrations that change what the app sees.
import type { FakeDatabase, Triggers, Values } from "./database";
import { raised } from "./errors";
import type { Insert, Json, Row, TableName } from "./schema";

const isTable = <T extends TableName>(table: TableName, name: T, row: Values | undefined): row is Row<T> & Values =>
  table === name && row !== undefined;

function maxCampaigns(value: Json | undefined): number | undefined {
  if (typeof value === "number") return value;
  if (typeof value === "object" && value !== null && !Array.isArray(value)) return Number(value["value"]);
  return undefined;
}

/** BEFORE triggers: what they change in the row, or an exception. */
function beforeWrite(db: FakeDatabase, table: TableName, next: Values, old: Values | undefined): Values {
  if (isTable(table, "profiles", next) && isTable(table, "profiles", old) && db.actor !== null) {
    const isAdmin = db.find("profiles", { id: db.actor })?.role === "admin";
    if (!isAdmin && next.role !== old.role) throw raised("Changing role is not permitted", "42501");
  }
  if (!isTable(table, "campaigns", next)) return {};

  if (old === undefined && db.find("profiles", { id: next.user_id })?.role !== "admin") {
    const limit = maxCampaigns(db.find("app_settings", { key: "max_campaigns_per_user" })?.value) ?? 0;
    const count = db.rows("campaigns", { user_id: next.user_id }).length;
    if (limit > 0 && count >= limit) {
      throw raised(
        `Campaign limit reached (${String(count)} of ${String(limit)}). Contact an administrator to raise the limit.`,
        "23514",
      );
    }
  }
  const pinned = next.people_profile_version_id;
  if (old !== undefined && pinned === old["people_profile_version_id"]) return {};
  const hasAssets = db.find("campaign_assets", { campaign_id: next.id }) !== undefined;
  if (old !== undefined && (hasAssets || old["status"] !== "draft")) {
    throw raised("The People Profile cannot be changed after generation has begun");
  }
  if (pinned === null) return { people_profile_access_status: "not_selected" };
  const version = db.find("people_profile_versions", { id: pinned });
  const profile = version && db.find("people_profiles", { id: version.people_profile_id });
  if (profile === undefined) throw raised("Selected People Profile version does not exist");
  if (profile.availability !== "active") throw raised("Selected People Profile is not available");
  const isInTeam =
    db.find("teams", { id: profile.team_id, owner_id: next.user_id }) ??
    db.find("team_members", { team_id: profile.team_id, user_id: next.user_id, status: "active" });
  if (isInTeam === undefined) throw raised("Selected People Profile belongs to another team");
  return { people_profile_access_status: "active" };
}

const nameOf = (db: FakeDatabase, userId: string) => db.find("profiles", { id: userId })?.full_name ?? null;

function notify(db: FakeDatabase, notification: Insert<"notifications">): void {
  db.insert("notifications", notification);
}

function notifyMembers(db: FakeDatabase, ownerId: string, type: string, title: string, what: string, data: NonNullable<Json>): void {
  const team = db.find("teams", { owner_id: ownerId });
  if (team === undefined) return;
  const message = `${nameOf(db, ownerId) ?? "Team owner"} ${what}`;
  for (const member of db.rows("team_members", { team_id: team.id, status: "active" })) {
    if (member.user_id !== ownerId) notify(db, { user_id: member.user_id, type, title, message, data });
  }
}

function notifyOwner(db: FakeDatabase, memberId: string, type: string, title: string, what: string, data: NonNullable<Json>): void {
  const membership = db.find("team_members", { user_id: memberId, status: "active" });
  const team = membership && db.find("teams", { id: membership.team_id });
  if (team === undefined || team.owner_id === memberId) return;
  // Concatenating a null name makes the whole message null.
  const name = nameOf(db, memberId);
  notify(db, { user_id: team.owner_id, type, title, message: name === null ? null : `${name} ${what}`, data });
}

function reconcilePost(db: FakeDatabase, postId: string): void {
  const statuses = db.rows("social_post_targets", { social_post_id: postId }).map(({ status }) => status);
  const post = db.find("social_posts", { id: postId });
  if (post === undefined || statuses.length === 0 || ["published", "cancelled"].includes(post.status)) return;
  const all = (status: string) => statuses.every((one) => one === status);
  const any = (status: string) => statuses.includes(status);
  const next = statuses.every((status) => ["published", "failed", "cancelled"].includes(status))
    ? all("published")
      ? "published"
      : all("cancelled")
        ? "cancelled"
        : any("published")
          ? "partially_published"
          : "failed"
    : any("publishing")
      ? "publishing"
      : post.status;
  if (next === post.status) return;
  const published = next === "published" || next === "partially_published";
  db.update(
    "social_posts",
    { id: postId },
    {
      status: next,
      ...(published ? { published_at: post.published_at ?? db.now() } : {}),
      ...(next === "cancelled" ? { cancelled_at: post.cancelled_at ?? db.now() } : {}),
    },
  );
}

/** AFTER triggers. `next` is missing for a delete, `old` for an insert. */
function afterWrite(db: FakeDatabase, table: TableName, next: Values | undefined, old: Values | undefined): void {
  const isInsert = old === undefined;

  if (isTable(table, "avatars", next) && isInsert) {
    const { id, name, user_id } = next;
    const data = { avatar_id: id, member_id: user_id };
    notifyOwner(db, user_id, "member_avatar_created", "New Avatar Created", `created a new avatar: ${name}`, data);
    notifyMembers(db, user_id, "owner_avatar_created", "New Avatar Available", `added a new avatar: ${name}`, {
      avatar_id: id,
      owner_id: user_id,
    });
  }
  if (isTable(table, "products", next) && isInsert) {
    const { id, name, user_id } = next;
    notifyMembers(db, user_id, "owner_product_created", "New Product Available", `added a new product: ${name}`, {
      product_id: id,
      owner_id: user_id,
    });
  }
  if (isTable(table, "campaigns", next) && !isInsert && next.status === "completed" && old["status"] !== "completed") {
    const { id, name, user_id } = next;
    const data = { campaign_id: id, member_id: user_id };
    notifyOwner(db, user_id, "member_campaign_complete", "Campaign Completed", `completed campaign: ${name}`, data);
    notifyMembers(
      db,
      user_id,
      "owner_campaign_complete",
      "New Campaign Available",
      `completed a new campaign: ${name}`,
      {
        campaign_id: id,
        owner_id: user_id,
      },
    );
  }
  if (isTable(table, "asset_shares", next) && isInsert) {
    const { resource_id, resource_type, shared_by, shared_with } = next;
    const resource =
      resource_type === "avatar" ? db.find("avatars", { id: resource_id }) : db.find("campaigns", { id: resource_id });
    const name = nameOf(db, shared_by);
    notify(db, {
      user_id: shared_with,
      type: "asset_shared",
      title: `${resource_type === "avatar" ? "Avatar" : "Campaign"} Shared With You`,
      message: name === null ? null : `${name} shared a ${resource_type} with you: ${resource?.name ?? ""}`,
      data: { resource_type, resource_id },
    });
  }
  if (isTable(table, "brand_kits", next) && next.is_default) {
    const isOther = (kit: Row<"brand_kits">) => kit.owner_id === next.owner_id && kit.id !== next.id && kit.is_default;
    if (db.find("brand_kits", isOther) !== undefined) db.update("brand_kits", isOther, { is_default: false });
  }
  if (isTable(table, "team_members", old) && (next === undefined || next["status"] === "removed")) {
    const isThere = db.find("teams", { id: old.team_id }) !== undefined;
    if (isThere) db.update("profiles", { id: old.user_id, active_team_id: old.team_id }, { active_team_id: null });
  }
  if (table === "social_post_targets") {
    const postId = (next ?? old)?.["social_post_id"];
    if (typeof postId === "string" && next?.["status"] !== old?.["status"]) reconcilePost(db, postId);
  }
  if (isTable(table, "ai_chat_messages", next)) {
    db.update("ai_chat_conversations", { id: next.conversation_id }, {});
  }
}

export const triggers: Triggers = { beforeWrite, afterWrite };
