// The database functions the app calls, as the migrations define them.
import type { FakeDatabase } from "./database";
import { raised, UnknownRequest } from "./errors";
import {
  badArguments,
  isFunction,
  type FunctionArgs,
  type FunctionName,
  type FunctionReturns,
  type Json,
  type Row,
} from "./schema";

type Handler<F extends FunctionName> = (db: FakeDatabase, args: FunctionArgs<F>, caller: string) => FunctionReturns<F>;

function ownTeam(db: FakeDatabase, teamId: string, caller: string, refusal: string): Row<"teams"> {
  const team = db.find("teams", { id: teamId });
  if (team === undefined) throw raised("Team not found");
  if (team.owner_id !== caller) throw raised(refusal);
  return team;
}

function setRole(db: FakeDatabase, team: Row<"teams">, member: string, role: string): Row<"team_members"> {
  if (member === team.owner_id) throw raised("Cannot change owner role");
  const [row] = db.update("team_members", { team_id: team.id, user_id: member, status: "active" }, { role });
  if (row === undefined) throw raised("Active member not found");
  return row;
}

function teamForAdmin(db: FakeDatabase, teamId: string, caller: string, refusal: string): Row<"teams"> {
  if (db.find("profiles", { id: caller })?.role !== "admin") throw raised(refusal);
  const team = db.find("teams", { id: teamId });
  if (team === undefined) throw raised("Team not found");
  return team;
}

function managedPost(db: FakeDatabase, postId: string, caller: string): Row<"social_posts"> {
  const post = db.find("social_posts", { id: postId });
  const allowed =
    post !== undefined &&
    (post.team_id === null
      ? post.user_id === caller
      : db.find("teams", { id: post.team_id, owner_id: caller }) !== undefined ||
        (db.find("team_members", { team_id: post.team_id, user_id: caller, status: "active", role: "admin" }) !==
          undefined &&
          db.find("meta_connections", {
            team_id: post.team_id,
            allow_team_admin_publishing: true,
            status: "active",
          }) !== undefined));
  if (!allowed) throw raised("Not authorized to manage this post", "42501");
  return post;
}

function ownJob(
  db: FakeDatabase,
  id: string,
  caller: string,
  statuses: string[],
  refusal: string,
): Row<"automation_jobs"> {
  const job = db.find("automation_jobs", { id, user_id: caller });
  if (job === undefined || !statuses.includes(job.status)) throw raised(refusal);
  return job;
}

const isObject = (value: Json): value is Record<string, Json | undefined> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function commitVersion(
  db: FakeDatabase,
  assetId: string,
  content: Json,
  textContent: string | null,
  actor: string,
  source: string,
): Row<"standalone_assets"> {
  const asset = db.find("standalone_assets", { id: assetId });
  if (asset === undefined) throw raised("Asset not found", "P0002");
  if (asset.user_id !== actor) throw raised("Not authorized to modify this asset", "42501");
  if (!isObject(content)) throw raised("Asset content must be a JSON object", "22023");
  const keep = (version_number: number, kept: NonNullable<Json>, text_content: string | null) => {
    if (db.find("standalone_asset_versions", { standalone_asset_id: assetId, version_number }) !== undefined) return;
    db.insert("standalone_asset_versions", {
      standalone_asset_id: assetId,
      version_number,
      content: kept,
      text_content,
      created_by: actor,
    });
  };
  keep(asset.version_number, asset.content, asset.text_content);
  const version_number = asset.version_number + 1;
  const patch = { content, text_content: textContent, version_number, status: "completed" };
  const [updated = asset] = db.update("standalone_assets", { id: assetId }, patch);
  keep(version_number, content, textContent);
  db.insert("activity_logs", {
    actor_user_id: actor,
    entity_type: "standalone_asset",
    entity_id: assetId,
    action: source,
    metadata: { asset_type: asset.asset_type, new_version: version_number },
  });
  return updated;
}

const handlers: { [F in FunctionName]?: Handler<F> } = {
  admin_create_team_product(db, { p_team_id, p_payload }, caller) {
    const team = teamForAdmin(db, p_team_id, caller, "Only admins can create products for a team");
    const payload = isObject(p_payload) ? p_payload : {};
    const textOf = (key: string) => {
      const value = payload[key];
      return typeof value === "string" && value !== "" ? value : null;
    };
    const name = textOf("name");
    if (name === null || name.trim() === "") throw raised("Product name is required");
    const product = db.insert("products", {
      user_id: team.owner_id,
      name,
      category: textOf("category"),
      description: textOf("description") ?? "",
      key_features: payload["key_features"] ?? [],
      benefits: payload["benefits"] ?? [],
      pricing: textOf("pricing"),
      usp: textOf("usp"),
      offer_details: textOf("offer_details"),
      brand_voice: textOf("brand_voice"),
      call_to_action: textOf("call_to_action"),
      notes: textOf("notes"),
    });
    db.insert("activity_logs", {
      actor_user_id: caller,
      entity_type: "product",
      entity_id: product.id,
      action: "admin_created_team_product",
      metadata: { team_id: team.id, team_owner_id: team.owner_id },
    });
    return product;
  },

  admin_join_team(db, { p_team_id }, caller) {
    const team = teamForAdmin(db, p_team_id, caller, "Only admins can join teams in support mode");
    if (team.owner_id === caller) throw raised("Caller is already the team owner");
    const existing = db.find("team_members", { team_id: team.id, user_id: caller });
    if (existing === undefined) {
      return db.insert("team_members", {
        team_id: team.id,
        user_id: caller,
        invited_by: caller,
        status: "active",
        join_source: "admin_support",
      });
    }
    const invited_by = existing.invited_by ?? caller;
    const patch = { status: "active", join_source: "admin_support", invited_by };
    return db.update("team_members", { id: existing.id }, patch)[0] ?? existing;
  },

  admin_leave_team(db, { p_team_id }, caller) {
    const team = teamForAdmin(db, p_team_id, caller, "Only admins can use admin_leave_team");
    if (team.owner_id === caller) throw raised("Owner cannot leave their own team via admin_leave_team");
    db.delete("team_members", { team_id: team.id, user_id: caller, join_source: "admin_support" });
    db.update("profiles", { id: caller, active_team_id: team.id }, { active_team_id: null });
    return undefined;
  },

  campaign_set_people_profile_version(db, { p_campaign_id, p_version_id }, caller) {
    const campaign = db.find("campaigns", { id: p_campaign_id });
    if (campaign === undefined) throw raised("Campaign not found");
    if (campaign.user_id !== caller) throw raised("Not authorized to change this campaign");
    return db.update("campaigns", { id: p_campaign_id }, { people_profile_version_id: p_version_id })[0] ?? campaign;
  },

  cancel_user_job(db, { p_job_id }, caller) {
    const refusal = "Job not cancellable (not found, not owned, or not queued)";
    const job = ownJob(db, p_job_id, caller, ["queued"], refusal);
    const last_error = job.last_error ?? "Cancelled by user";
    const patch = { status: "dead_letter", last_error, locked_at: null, locked_by: null };
    return db.update("automation_jobs", { id: job.id }, patch)[0] ?? job;
  },

  clear_user_succeeded_jobs(db, _args, caller) {
    return db.delete("automation_jobs", { user_id: caller, status: "succeeded" }).length;
  },

  delete_user_job(db, { p_job_id }, caller) {
    const refusal = "Job not deletable (not found, not owned, or still active)";
    const job = ownJob(db, p_job_id, caller, ["succeeded", "failed", "dead_letter"], refusal);
    db.delete("automation_jobs", { id: job.id });
    return undefined;
  },

  demote_team_member(db, { p_team_id, p_member_user_id }, caller) {
    const team = ownTeam(db, p_team_id, caller, "Only the team owner can demote admins");
    return setRole(db, team, p_member_user_id, "member");
  },

  get_invitation_preview(db, { p_token }) {
    return db
      .rows("team_invitations", { token: p_token })
      .map(({ team_id, invited_by, email, expires_at, status }) => ({
        team_name: db.one("teams", { id: team_id }).name,
        // Null where the profile has no name, and for an invite link, which has no address.
        inviter_name: db.one("profiles", { id: invited_by }).full_name as string,
        email: email as string,
        expires_at,
        status,
      }));
  },

  get_public_app_setting(db, { p_key }) {
    if (!["maintenance_mode", "app_name", "support_email"].includes(p_key)) {
      throw raised(`Setting ${p_key} is not publicly readable`, "42501");
    }
    return db.find("app_settings", { key: p_key })?.value ?? null;
  },

  get_team_member_ids(db, { p_team_id }) {
    return db.rows("team_members", { team_id: p_team_id, status: "active" }).map(({ user_id }) => ({ user_id }));
  },

  promote_team_member(db, { p_team_id, p_member_user_id }, caller) {
    const team = ownTeam(db, p_team_id, caller, "Only the team owner can promote members");
    return setRole(db, team, p_member_user_id, "admin");
  },

  retry_user_job(db, { p_job_id }, caller) {
    const refusal = "Job not retryable (not found, not owned, or not failed)";
    const job = ownJob(db, p_job_id, caller, ["failed", "dead_letter"], refusal);
    const patch = {
      status: "queued",
      attempts: 0,
      locked_at: null,
      locked_by: null,
      last_error: null,
      run_after: db.now(),
    };
    return db.update("automation_jobs", { id: job.id }, patch)[0] ?? job;
  },

  save_ai_chat_output_as_asset(db, { p_message_id }, caller) {
    const message = db.find("ai_chat_messages", { id: p_message_id });
    if (message === undefined) throw raised("Message not found", "P0002");
    const conversation = db.find("ai_chat_conversations", { id: message.conversation_id });
    if (conversation?.user_id !== caller) throw raised("Not authorized to save this message", "42501");
    const existing = db.find("standalone_assets", { source_message_id: message.id, user_id: caller });
    if (existing !== undefined) return existing.id;
    if (message.message_kind !== "asset") throw raised("Only asset messages can be saved", "55000");
    if (message.generation_status !== "completed") {
      throw raised(`Only completed outputs can be saved (current: ${message.generation_status})`, "55000");
    }
    const content = message.structured_content;
    if (message.asset_type === null || content === null || !isObject(content)) {
      throw raised("Message does not contain a valid structured asset", "22023");
    }
    const title = typeof content["title"] === "string" ? content["title"].trim() : "";
    const fallback = message.asset_type.replaceAll("_", " ").replaceAll(/\b\w/g, (letter) => letter.toUpperCase());
    const text_content = message.content === "" ? null : message.content;
    const asset = db.insert("standalone_assets", {
      user_id: caller,
      source_conversation_id: message.conversation_id,
      source_message_id: message.id,
      asset_type: message.asset_type,
      title: title === "" ? fallback : title,
      content,
      text_content,
    });
    for (const image of db.rows("ai_chat_message_images", { message_id: message.id, status: "completed" })) {
      const { file_path, height, mime_type, prompt, status, variation_index, width } = image;
      if (file_path === null) continue;
      db.insert("standalone_asset_images", {
        standalone_asset_id: asset.id,
        file_path,
        height,
        mime_type,
        prompt,
        status,
        variation_index,
        width,
      });
    }
    db.insert("standalone_asset_versions", {
      standalone_asset_id: asset.id,
      version_number: 1,
      content,
      text_content,
      created_by: caller,
    });
    return asset.id;
  },

  social_post_cancel(db, { p_post_id }, caller) {
    const post = managedPost(db, p_post_id, caller);
    if (["published", "cancelled"].includes(post.status)) throw raised(`Post is already ${post.status}`, "55000");
    const cancelled = db.update(
      "social_post_targets",
      (target) => target.social_post_id === post.id && ["scheduled", "retry_wait", "failed"].includes(target.status),
      { status: "cancelled", locked_at: null, locked_by: null },
    );
    const targets = db.rows("social_post_targets", { social_post_id: post.id });
    const skipped = targets.filter(({ status }) => !["cancelled", "published"].includes(status));
    const inFlight = skipped.filter(({ status }) => status === "publishing").length;
    const parent = targets.some(({ status }) => status === "published") ? "partially_published" : "cancelled";
    if (inFlight === 0) {
      const cancelled_at = parent === "cancelled" ? db.now() : post.cancelled_at;
      db.update("social_posts", { id: post.id }, { status: parent, cancelled_at, updated_by: caller });
    }
    return {
      post_id: post.id,
      cancelled_target_ids: cancelled.map(({ id }) => id),
      skipped_target_ids: skipped.map(({ id }) => id),
      in_flight_count: inFlight,
      parent_status: inFlight === 0 ? parent : post.status,
    };
  },

  social_post_reschedule(db, { p_post_id, p_new_utc, p_new_tz }, caller) {
    const post = managedPost(db, p_post_id, caller);
    if (Date.parse(p_new_utc) < Date.now() + 60_000) {
      throw raised("New time must be at least 60 seconds in the future", "22023");
    }
    if (!["scheduled", "failed", "partially_published"].includes(post.status)) {
      throw raised(`Cannot reschedule a ${post.status} post`, "55000");
    }
    const targets = db.rows("social_post_targets", { social_post_id: post.id });
    if (targets.some(({ status }) => status === "publishing")) {
      throw raised("Some destinations are currently publishing", "55000");
    }
    db.update(
      "social_posts",
      { id: post.id },
      {
        scheduled_at: p_new_utc,
        scheduled_timezone: p_new_tz,
        status: post.status === "failed" ? "scheduled" : post.status,
        updated_by: caller,
        last_error: null,
      },
    );
    const moved = targets.filter(({ status }) => ["scheduled", "retry_wait", "failed"].includes(status));
    for (const { id } of moved) {
      const patch = { next_attempt_at: p_new_utc, status: "scheduled", last_error: null };
      db.update("social_post_targets", { id }, patch);
    }
    return {
      post_id: post.id,
      scheduled_at: p_new_utc,
      scheduled_timezone: p_new_tz,
      targets_updated: moved.length,
    };
  },

  social_post_target_retry(db, { p_target_id }, caller) {
    const target = db.find("social_post_targets", { id: p_target_id });
    if (target === undefined) throw raised("Target not found", "P0002");
    const post = managedPost(db, target.social_post_id, caller);
    if (target.status !== "failed") {
      throw raised(`Only failed targets can be retried (current: ${target.status})`, "55000");
    }
    db.update(
      "social_post_targets",
      { id: target.id },
      {
        status: "scheduled",
        next_attempt_at: db.now(),
        locked_at: null,
        locked_by: null,
        last_error: null,
        meta_error_code: null,
        meta_error_subcode: null,
        attempt_count: 0,
      },
    );
    const published = db.rows("social_post_targets", { social_post_id: post.id, status: "published" }).length;
    const parent = post.status === "failed" ? (published > 0 ? "partially_published" : "scheduled") : post.status;
    if (parent !== post.status) {
      db.update("social_posts", { id: post.id }, { status: parent, last_error: null, updated_by: caller });
    }
    return { target_id: target.id, target_status: "scheduled", parent_status: parent };
  },

  standalone_asset_restore_version(db, { p_asset_id, p_version_number }, caller) {
    if (db.find("standalone_assets", { id: p_asset_id, user_id: caller }) === undefined) {
      throw raised("Not authorized to modify this asset", "42501");
    }
    const version = db.find("standalone_asset_versions", {
      standalone_asset_id: p_asset_id,
      version_number: p_version_number,
    });
    if (version === undefined) throw raised("Version not found", "P0002");
    const content = { ...(isObject(version.content) ? version.content : {}), restored_from: p_version_number };
    return commitVersion(db, p_asset_id, content, version.text_content, caller, "restored");
  },

  standalone_asset_save_edit(db, { p_asset_id, p_content, p_text_content }, caller) {
    return commitVersion(db, p_asset_id, p_content, p_text_content, caller, "edited");
  },

  transfer_team_ownership(db, { p_team_id, p_new_owner_id }, caller) {
    if (p_new_owner_id === caller) throw raised("Cannot transfer ownership to yourself");
    const team = ownTeam(db, p_team_id, caller, "Only the current team owner can transfer ownership");
    const member = db.find("team_members", { team_id: team.id, user_id: p_new_owner_id, status: "active" });
    if (member === undefined) throw raised("New owner must be an active member of the team");
    const [moved = team] = db.update("teams", { id: team.id }, { owner_id: p_new_owner_id });
    db.delete("team_members", { id: member.id });
    const own = db.update(
      "team_members",
      { team_id: team.id, user_id: caller },
      { status: "active", invited_by: p_new_owner_id },
    );
    if (own.length === 0) {
      db.insert("team_members", { team_id: team.id, user_id: caller, invited_by: p_new_owner_id, status: "active" });
    }
    return moved;
  },
};

/** What anyone may call without signing in. */
const openFunctions: readonly string[] = ["get_invitation_preview", "get_public_app_setting"];

function call<F extends FunctionName>(db: FakeDatabase, name: F, args: FunctionArgs<F>, caller: string): unknown {
  const handler = handlers[name];
  if (handler === undefined) throw new UnknownRequest(`database function ${name}`);
  return db.transaction(() => handler(db, args, caller));
}

export function callFunction(
  db: FakeDatabase,
  name: string,
  args: Record<string, unknown>,
  caller: string | null,
): unknown {
  if (!isFunction(name)) throw new UnknownRequest(`database function ${name}`);
  const problem = badArguments(name, Object.keys(args));
  if (problem !== undefined) throw new UnknownRequest(`database function ${name}: ${problem}`);
  if (caller === null && !openFunctions.includes(name)) {
    throw new UnknownRequest(`database function ${name}, signed out`);
  }
  return call(db, name, args as FunctionArgs<typeof name>, caller ?? "");
}
