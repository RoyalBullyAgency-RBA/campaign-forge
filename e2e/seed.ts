// Rows a test starts with, with only what it cares about spelled out.
import type { NewAccount } from "./fake/auth";
import type { FakeBackend } from "./fake/backend";
import type { Insert, Row } from "./fake/schema";

export type SeedUser = Row<"profiles">;

export const asAccount = (backend: FakeBackend, account: NewAccount): SeedUser => backend.auth.addAccount(account);

export const seedAvatar = (
  { db }: FakeBackend,
  user: SeedUser,
  given: Partial<Insert<"avatars">> = {},
): Row<"avatars"> =>
  db.insert("avatars", {
    user_id: user.id,
    name: "Busy Bella",
    industry: "Hospitality",
    audience_type: "B2B",
    ...given,
  });

export const seedProduct = (
  { db }: FakeBackend,
  user: SeedUser,
  given: Partial<Insert<"products">> = {},
): Row<"products"> =>
  db.insert("products", {
    user_id: user.id,
    name: "Table Tamer",
    category: "SaaS",
    description: "Fills empty tables.",
    ...given,
  });

export function seedCampaign(
  backend: FakeBackend,
  user: SeedUser,
  given: Partial<Insert<"campaigns">> = {},
): Row<"campaigns"> {
  return backend.db.insert("campaigns", {
    user_id: user.id,
    avatar_id: given.avatar_id ?? seedAvatar(backend, user).id,
    product_id: given.product_id ?? seedProduct(backend, user).id,
    name: "Spring Launch",
    channel_mix: ["campaign_brief", "video_script"],
    ...given,
  });
}

export const seedAsset = (
  { db }: FakeBackend,
  campaign: Row<"campaigns">,
  given: Partial<Insert<"campaign_assets">> = {},
): Row<"campaign_assets"> =>
  db.insert("campaign_assets", {
    campaign_id: campaign.id,
    asset_type: "campaign_brief",
    title: "Campaign Brief",
    status: "completed",
    text_content: "Win the spring.",
    ...given,
  });

export const seedJob = (
  { db }: FakeBackend,
  user: SeedUser,
  given: Partial<Insert<"automation_jobs">> = {},
): Row<"automation_jobs"> =>
  db.insert("automation_jobs", {
    user_id: user.id,
    job_type: "campaign_generate_full",
    idempotency_key: crypto.randomUUID(),
    ...given,
  });

/** A team `owner` owns, with `members` in it, as the active team of them all. */
export function seedTeam({ db }: FakeBackend, owner: SeedUser, members: SeedUser[] = [], name = "Acme"): Row<"teams"> {
  const team = db.insert("teams", { name, owner_id: owner.id });
  for (const { id } of members) db.insert("team_members", { team_id: team.id, user_id: id, invited_by: owner.id });
  for (const { id } of [owner, ...members]) db.update("profiles", { id }, { active_team_id: team.id });
  return team;
}

/** An active Meta connection with a page that can be published to. */
export function seedMeta({ db }: FakeBackend, user: SeedUser, given: Partial<Insert<"meta_connections">> = {}) {
  const connection = db.insert("meta_connections", {
    user_id: user.id,
    meta_user_id: "1001",
    meta_display_name: "Ada on Meta",
    granted_scopes: [
      "pages_show_list",
      "pages_read_engagement",
      "pages_manage_posts",
      "instagram_basic",
      "instagram_content_publish",
    ],
    ...given,
  });
  const account = db.insert("meta_accounts", {
    connection_id: connection.id,
    platform: "facebook_page",
    external_account_id: "2001",
    account_name: "Acme Page",
    can_publish: true,
    is_selected: true,
  });
  return { connection, account };
}
