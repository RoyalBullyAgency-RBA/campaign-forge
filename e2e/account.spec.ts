// The generation queue, settings, and the public data-deletion lookup.
import { createHash } from "node:crypto";
import type { Page } from "@playwright/test";
import { PASSWORD } from "./fake/auth";
import { PNG } from "./fake/storage";
import { seedJob, seedMeta, seedTeam } from "./seed";
import { expect, failedRequest, test, toast } from "./test";

const done = (page: Page, message: string) => expect(toast(page, message)).toBeVisible();

test.describe("generation queue", () => {
  test("jobs are counted, filtered and searched", async ({ app, backend, user }) => {
    seedJob(backend, user, { status: "running", job_type: "campaign_build_zip" });
    seedJob(backend, user, { status: "failed", last_error: "AI gateway error 429" });
    await app.goto("/jobs");
    const rows = app.getByRole("row");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(1)).toContainText("Rate limit exceeded. Please try again in a moment.");
    await app.getByPlaceholder("Search jobs...").fill("zip");
    await expect(rows).toHaveCount(2);
    await app.getByPlaceholder("Search jobs...").fill("");
    await app.getByRole("combobox").first().click();
    await app.getByRole("option", { name: "Failed" }).click();
    await expect(rows).toHaveCount(2);
    await expect(rows.nth(1)).toContainText("Campaign Generate Full");
  });

  test("they are paged", async ({ app, backend, user }) => {
    for (let index = 0; index < 13; index += 1) seedJob(backend, user);
    await app.goto("/jobs");
    await expect(app.getByText("Showing 1–12 of 13 results")).toBeVisible();
    await app.getByRole("button", { name: "Next" }).click();
    await expect(app.getByText("Showing 13–13 of 13 results")).toBeVisible();
    await expect(app.getByRole("row")).toHaveCount(2);
  });

  test("a failed job is queued again", async ({ app, backend, user }) => {
    const job = seedJob(backend, user, { status: "failed", last_error: "Boom", attempts: 10 });
    backend.db.insert("generation_logs", {
      user_id: user.id,
      automation_job_id: job.id,
      event_type: "job_failed",
      level: "error",
      message: "It went boom",
    });
    await app.goto("/jobs");
    await app.getByRole("cell", { name: "Boom" }).click();
    await expect(app.getByRole("dialog").getByText("It went boom")).toBeVisible();
    await app.getByRole("button", { name: "Re-queue Job" }).click();
    await done(app, "Job re-queued");
    await expect(app.getByRole("cell", { name: "Queued" })).toBeVisible();
    expect(backend.db.one("automation_jobs", {})).toMatchObject({ status: "queued", attempts: 0, last_error: null });
  });

  test("a job is deleted", async ({ app, backend, user }) => {
    seedJob(backend, user, { status: "succeeded" });
    await app.goto("/jobs");
    await app.getByRole("cell", { name: "Campaign Generate Full" }).click();
    await app.getByRole("button", { name: "Delete Job" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Delete Job" }).click();
    await done(app, "Job deleted");
    await expect(app.getByRole("heading", { name: "No jobs found" })).toBeVisible();
    expect(backend.db.rows("automation_jobs")).toEqual([]);
  });

  test("completed jobs are cleared, and no others", async ({ app, backend, user }) => {
    seedJob(backend, user, { status: "succeeded" });
    seedJob(backend, user, { status: "succeeded" });
    seedJob(backend, user, { status: "running" });
    await app.goto("/jobs");
    await app.getByRole("button", { name: "Clear Completed (2)" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Clear Completed" }).click();
    await done(app, "Completed jobs cleared");
    await expect(app.getByRole("row")).toHaveCount(2);
    expect(backend.db.rows("automation_jobs").map(({ status }) => status)).toEqual(["running"]);
  });
});

test.describe("settings", () => {
  test("the name is changed", async ({ app, backend, user }) => {
    await app.goto("/settings");
    await app.getByPlaceholder("Your name").fill("Ada King");
    await app.getByRole("button", { name: "Save changes" }).click();
    await done(app, "Profile updated");
    await expect(app.getByRole("banner").getByText("Ada King")).toBeVisible();
    expect(backend.db.one("profiles", { id: user.id }).full_name).toBe("Ada King");
  });

  test("a photo is uploaded", async ({ app, backend, user }) => {
    await app.goto("/settings");
    await app.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: PNG });
    await done(app, "Avatar updated");
    await expect(app.getByAltText("Avatar")).toHaveJSProperty("naturalWidth", 1);
    expect(backend.storage.paths("profile-media")).toEqual([`${user.id}/avatar.png`]);
    expect(backend.db.one("profiles", { id: user.id }).avatar_url).toMatch(/[/]profile-media[/].*[/]avatar[.]png$/);
  });

  test("the password is changed, given the current one", async ({ app, backend, consoleErrors, user }) => {
    consoleErrors.push(failedRequest(400, "Bad Request"));
    await app.goto("/settings");
    const [current, next, confirm] = [0, 1, 2].map((index) => app.locator("input[type=password]").nth(index));
    const submit = app.getByRole("button", { name: "Update password" });
    await current?.fill("wrong");
    await next?.fill("another password");
    await confirm?.fill("another passwird");
    await submit.click();
    await done(app, "New passwords do not match");
    await confirm?.fill("another password");
    await submit.click();
    await done(app, "Current password is incorrect");
    expect(backend.auth.hasPassword(user.email, PASSWORD)).toBe(true);
    await current?.fill(PASSWORD);
    await submit.click();
    await done(app, "Password changed successfully");
    expect(backend.auth.hasPassword(user.email, "another password")).toBe(true);
  });

  test("a new email has to be confirmed", async ({ app }) => {
    await app.goto("/settings");
    await app.getByRole("button", { name: "Change Email" }).click();
    await app.getByPlaceholder("new@example.com").fill("king@example.com");
    await app.getByRole("button", { name: "Send Verification Email" }).click();
    await done(
      app,
      "A verification email has been sent to king@example.com. Check your inbox and click the link to confirm the change.",
    );
    await expect(app.getByText("ada@example.com")).toBeVisible();
  });

  test("connecting Meta leads to its sign-in, and back", async ({ app, backend }) => {
    const signInPage = "https://www.facebook.com/v23.0/dialog/oauth?client_id=fake&state=fake";
    backend.allowPage(signInPage);
    await app.goto("/settings");
    await app.getByRole("button", { name: "Connect Meta" }).click();
    await expect(app).toHaveURL(signInPage);
    expect(backend.callsTo("meta-oauth-start")).toEqual([{ team_id: null, return_path: "/settings" }]);

    await app.goto("/settings?meta=denied");
    await done(app, "Meta connection cancelled: you declined the permission dialog.");
    await expect(app).toHaveURL(/[/]settings$/);
  });

  test("a destination is turned off", async ({ app, backend, user }) => {
    const { connection, account } = seedMeta(backend, user);
    await app.goto("/settings");
    const toggle = app.getByRole("listitem").filter({ hasText: "Acme Page" }).getByRole("switch");
    await expect(toggle).toBeChecked();
    await toggle.click();
    await expect(toggle).not.toBeChecked();
    await expect.poll(() => backend.db.one("meta_accounts", { id: account.id }).is_selected).toBe(false);
    expect(backend.callsTo("meta-select-accounts")).toEqual([
      { connection_id: connection.id, selections: [{ account_id: account.id, is_selected: false }] },
    ]);
  });

  test("Meta is refreshed and disconnected", async ({ app, backend, user }) => {
    seedMeta(backend, user, { status: "reconnect_required" });
    await app.goto("/settings");
    await expect(app.getByText("This connection needs attention. Try Refresh or reconnect.")).toBeVisible();
    await app.getByRole("button", { name: "Refresh" }).click();
    await done(app, "Meta connection refreshed");
    await expect(app.getByText("This connection needs attention. Try Refresh or reconnect.")).toBeHidden();
    await app.getByRole("button", { name: "Disconnect" }).click();
    await app.getByRole("alertdialog").getByRole("button", { name: "Disconnect" }).click();
    await done(app, "Disconnected from Meta");
    await expect(app.getByRole("button", { name: "Connect Meta" })).toBeVisible();
    expect(backend.db.one("meta_connections", {}).status).toBe("disconnected");
    expect(backend.db.one("meta_accounts", {})).toMatchObject({ status: "revoked", can_publish: false });
  });

  test("a team owner lets admins publish", async ({ app, backend, user }) => {
    const team = seedTeam(backend, user);
    seedMeta(backend, user, { team_id: team.id });
    await app.goto("/settings");
    await app.getByRole("switch").first().click();
    await done(app, "Updated");
    expect(backend.db.one("meta_connections", {}).allow_team_admin_publishing).toBe(true);
  });

  test("the account is deleted once DELETE is typed", async ({ app, backend, user }) => {
    await app.goto("/settings");
    await app.getByRole("button", { name: "Delete My Account" }).click();
    const confirm = app.getByRole("button", { name: "Permanently Delete Account" });
    await expect(confirm).toBeDisabled();
    await app.getByPlaceholder("Type DELETE to confirm").fill("DELETE");
    await confirm.click();
    await done(app, "Your account has been deleted.");
    await expect(app).toHaveURL(/[/]login$/);
    expect(backend.db.rows("profiles", { id: user.id })).toEqual([]);
  });
});

test.describe("data deletion", () => {
  const CODE = "0123456789abcdef0123456789abcdef";

  test("a request is looked up by its code", async ({ backend, page }) => {
    backend.db.insert("meta_data_deletion_requests", {
      confirmation_code_hash: createHash("sha256").update(CODE).digest("hex"),
      status: "completed",
      requested_at: "2026-01-02T15:04:05Z",
      completed_at: "2026-01-03T15:04:05Z",
    });
    await page.goto("/data-deletion");
    await page.getByPlaceholder("Confirmation code").fill(` ${CODE} `);
    await page.getByRole("button", { name: "Check status" }).click();
    await expect(page.getByRole("definition")).toHaveText([
      CODE,
      "completed",
      "1/2/2026, 10:04:05 AM",
      "1/3/2026, 10:04:05 AM",
    ]);
  });

  test("a code in the link is looked up at once", async ({ backend, page }) => {
    backend.db.insert("meta_data_deletion_requests", {
      confirmation_code_hash: createHash("sha256").update(CODE).digest("hex"),
    });
    await page.goto(`/data-deletion?code=${CODE}`);
    await expect(page.getByRole("definition").nth(1)).toHaveText("pending");
    await expect(page.getByRole("definition").nth(3)).toHaveText("—");
  });

  test("a code that isn't found says so", async ({ consoleErrors, page }) => {
    consoleErrors.push(failedRequest(404, "Not Found"));
    await page.goto("/data-deletion");
    await page.getByPlaceholder("Confirmation code").fill(CODE);
    await page.getByRole("button", { name: "Check status" }).click();
    await expect(page.getByText("No deletion request matches that code.")).toBeVisible();
  });

  test("too many lookups say so", async ({ backend, consoleErrors, page }) => {
    consoleErrors.push(failedRequest(429, "Too Many Requests"));
    backend.fail("meta-deletion-status", 429, "Too many requests");
    await page.goto(`/data-deletion?code=${CODE}`);
    await expect(page.getByText("Too many lookups. Please wait a minute and try again.")).toBeVisible();
  });

  test("what cannot be a code is not looked up", async ({ backend, page }) => {
    await page.goto("/data-deletion");
    await page.getByPlaceholder("Confirmation code").fill("hello");
    await page.getByRole("button", { name: "Check status" }).click();
    await expect(page.getByText(/^Enter the confirmation code you received/)).toBeVisible();
    expect(backend.functionCalls).toEqual([]);
  });
});
