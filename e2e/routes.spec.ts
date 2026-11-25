import { readFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { routesOf } from "./app-routes";
import type { FakeBackend } from "./fake/backend";
import { asAccount, seedAsset, seedAvatar, seedCampaign, seedMeta, seedProduct, seedTeam, type SeedUser } from "./seed";
import { expect, signIn, test } from "./test";

interface Route {
  /** Makes what the route shows, and returns where to open it. */
  open: (backend: FakeBackend, user: SeedUser) => string;
  /** Content only this page has. */
  shows: (page: Page) => Promise<void>;
}

const heading = (name: string | RegExp) => async (page: Page) => {
  await expect(page.getByRole("heading", { name, exact: typeof name === "string" })).toBeVisible();
};

const shows = async (page: Page, ...texts: string[]) => {
  for (const text of texts) await expect(page.getByText(text, { exact: true }).first()).toBeVisible();
};

const at = (path: string) => () => path;

const signedOut: Record<string, Route> = {
  "/login": { open: at("/login"), shows: heading("Welcome back") },
  "/register": { open: at("/register"), shows: heading("Create account") },
  "/forgot-password": { open: at("/forgot-password"), shows: heading("Forgot password?") },
  "/reset-password": {
    open: at("/reset-password"),
    shows: (page) => shows(page, "This link is invalid or has expired."),
  },
  "/accept-invite": {
    open(backend) {
      const owner = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
      const team = seedTeam(backend, owner);
      const { token } = backend.db.insert("team_invitations", {
        team_id: team.id,
        invited_by: owner.id,
        email: "new@example.com",
      });
      return `/accept-invite?token=${token}`;
    },
    shows: heading("You've been invited to Acme"),
  },
  "/privacy": { open: at("/privacy"), shows: heading("Privacy Policy") },
  "/terms": { open: at("/terms"), shows: heading("Terms of Service") },
  "/data-deletion": { open: at("/data-deletion"), shows: heading("Check a deletion request") },
  "*": { open: at("/no/such/page"), shows: (page) => shows(page, "/no/such/page") },
};

const signedIn: Record<string, Route> = {
  "/": { open: at("/"), shows: heading("Welcome back, Ada") },
  "/dashboard": { open: at("/dashboard"), shows: heading("Campaign Workflow") },
  "/avatars": {
    open: (backend, user) => (seedAvatar(backend, user), "/avatars"),
    shows: heading("Busy Bella"),
  },
  "/avatars/:id": {
    open: (backend, user) => `/avatars/${seedAvatar(backend, user, { desires: ["A full house"] }).id}`,
    shows: (page) => shows(page, "Busy Bella", "A full house", "No campaigns use this avatar yet"),
  },
  "/people-profiles": { open: at("/people-profiles"), shows: heading("A team workspace is required") },
  "/people-profiles/:id": {
    open(backend, user) {
      const team = seedTeam(backend, user);
      const connection = backend.db.insert("people_profile_connections", { team_id: team.id, created_by: user.id });
      const { id } = backend.db.insert("people_profiles", {
        connection_id: connection.id,
        team_id: team.id,
        display_name: "Rosalind",
        external_person_id: crypto.randomUUID(),
      });
      return `/people-profiles/${id}`;
    },
    shows: async (page) => {
      await heading("Rosalind")(page);
      await shows(page, "No imported files are available for this profile yet.");
    },
  },
  "/products": {
    open: (backend, user) => (seedProduct(backend, user), "/products"),
    shows: heading("Table Tamer"),
  },
  "/products/:id": {
    open: (backend, user) => `/products/${seedProduct(backend, user, { usp: "No phone calls" }).id}`,
    shows: (page) => shows(page, "Table Tamer", "No phone calls"),
  },
  "/brand-kit": { open: at("/brand-kit"), shows: heading("No brand kits yet") },
  "/campaigns": {
    open: (backend, user) => (seedCampaign(backend, user), "/campaigns"),
    shows: heading("Spring Launch"),
  },
  "/campaigns/:id": {
    open: (backend, user) => `/campaigns/${seedCampaign(backend, user, { objective: "Fill the terrace" }).id}`,
    shows: (page) => shows(page, "Spring Launch", "Fill the terrace", "Busy Bella", "Table Tamer"),
  },
  "/campaigns/:id/assets/:assetId": {
    open(backend, user) {
      const campaign = seedCampaign(backend, user);
      return `/campaigns/${campaign.id}/assets/${seedAsset(backend, campaign).id}`;
    },
    shows: async (page) => {
      await heading("Campaign Brief")(page);
      await shows(page, "Win the spring.");
    },
  },
  "/campaigns/:id/custom-assets/:customAssetId": {
    open(backend, user) {
      const campaign = seedCampaign(backend, user);
      const asset = backend.db.insert("custom_assets", {
        campaign_id: campaign.id,
        user_id: user.id,
        title: "Opening FAQ",
        content: "We open at nine.",
      });
      return `/campaigns/${campaign.id}/custom-assets/${asset.id}`;
    },
    shows: async (page) => {
      await heading("Opening FAQ")(page);
      await shows(page, "We open at nine.");
    },
  },
  "/jobs": { open: at("/jobs"), shows: heading("No jobs found") },
  "/assets": { open: at("/assets"), shows: (page) => shows(page, "No assets yet") },
  "/assets/:assetId": {
    open(backend, user) {
      const asset = backend.db.insert("standalone_assets", {
        user_id: user.id,
        asset_type: "ad_copy",
        title: "Autumn ad",
        content: { headline: "Leaves and lattes" },
        text_content: "Leaves and lattes",
      });
      return `/assets/${asset.id}`;
    },
    shows: heading("Autumn ad"),
  },
  "/publishing": { open: at("/publishing"), shows: (page) => shows(page, "No posts in this view.") },
  "/team": { open: at("/team"), shows: heading("Personal workspace") },
  "/settings": {
    open: (backend, user) => (seedMeta(backend, user), "/settings"),
    shows: (page) => shows(page, "Connected as Ada on Meta", "Acme Page", "ada@example.com"),
  },
};

const forAdmin: Record<string, Route> = {
  "/admin": { open: at("/admin"), shows: heading("Admin Dashboard") },
  "/admin/users": { open: at("/admin/users"), shows: heading("Users") },
  "/admin/users/:userId": {
    open(backend) {
      const other = asAccount(backend, { email: "grace@example.com", full_name: "Grace Hopper" });
      seedCampaign(backend, other, { name: "Compiler Week" });
      return `/admin/users/${other.id}`;
    },
    shows: (page) => shows(page, "Grace Hopper", "Compiler Week"),
  },
  "/admin/campaigns": { open: at("/admin/campaigns"), shows: heading("All Campaigns") },
  "/admin/jobs": { open: at("/admin/jobs"), shows: heading("Job Monitoring") },
  "/admin/activity": { open: at("/admin/activity"), shows: heading("Activity Logs") },
  "/admin/storage": { open: at("/admin/storage"), shows: heading("Storage & Exports") },
  "/admin/prompts": { open: at("/admin/prompts"), shows: heading("AI Prompts") },
  "/admin/teams": { open: at("/admin/teams"), shows: heading("Teams") },
  "/admin/teams/:teamId": {
    open: (backend, user) => `/admin/teams/${seedTeam(backend, user).id}`,
    shows: heading("Acme"),
  },
  "/admin/settings": { open: at("/admin/settings"), shows: heading("Admin Settings") },
};

for (const [path, { open, shows: check }] of Object.entries(signedOut)) {
  test(`${path} opens signed out`, async ({ backend, page, user }) => {
    await page.goto(open(backend, user));
    await check(page);
  });
}

for (const [path, { open, shows: check }] of Object.entries(signedIn)) {
  test(`${path} opens`, async ({ app, backend, user }) => {
    await app.goto(open(backend, user));
    await check(app);
  });
}

for (const [path, { open, shows: check }] of Object.entries(forAdmin)) {
  test(`${path} opens for an admin`, async ({ backend, page }) => {
    const admin = asAccount(backend, { email: "root@example.com", full_name: "Root", role: "admin" });
    await signIn(page, backend, admin.id);
    await page.goto(open(backend, admin));
    await check(page);
  });

  test(`${path} is refused to a user`, async ({ app, backend, user }) => {
    await app.goto(open(backend, user));
    await expect(app.getByRole("heading", { name: "Access Denied" })).toBeVisible();
  });
}

for (const path of [...Object.keys(signedIn), ...Object.keys(forAdmin)]) {
  test(`${path} sends a signed-out visitor to sign in`, async ({ page }) => {
    await page.goto(path.replaceAll(/:\w+/g, "some-id"));
    await expect(page).toHaveURL(/[/]login$/);
    await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
  });
}

test("every route of the app is opened", () => {
  const routes = routesOf("src/App.tsx", readFileSync("src/App.tsx", "utf8"));
  const opened = [signedOut, signedIn, forAdmin].flatMap((group) => Object.keys(group));
  expect(opened.toSorted()).toEqual(routes.toSorted());
});

test.describe("the routes are read from the JSX", () => {
  const read = (routes: string, imports = `import { Route, Routes } from "react-router-dom";`) =>
    routesOf("App.tsx", `${imports} const app = <Routes>${routes}</Routes>;`);

  test("however a path is written, and inside a layout route", () => {
    expect(
      read(`
        <Route element={<ReportsPage />} path="/reports" />
        <Route path={"/quoted"} element={<A />} />
        <Route path={\`/template\`} element={<A />} />
        <Route element={<Layout />}>
          <Route path="/inside" element={<A />} />
        </Route>
        <Route path="/parent" element={<A />}>
          <Route path="child" element={<A />} />
        </Route>
        <Route path="*" element={<A />} />
      `),
    ).toEqual(["/reports", "/quoted", "/template", "/inside", "/parent", "/parent/child", "*"]);
  });

  test("under whatever name React Router's Route is imported", () => {
    const routes = `
      <Route path="/plain" element={<A />} />
      <AppRoute path="/reports" element={<ReportsPage />} />
      <Router.Route path="/namespaced" element={<A />} />
    `;
    const imports = `import { Route, Route as AppRoute } from "react-router-dom"; import * as Router from "react-router";`;
    expect(read(routes, imports)).toEqual(["/plain", "/reports", "/namespaced"]);
  });

  test("only React Router's Route", () => {
    const routes = `<Route path="/mine" element={<A />} /><AppRoute path="/reports" element={<A />} />`;
    const imports = `import { Route } from "./mine"; import { Route as AppRoute } from "react-router-dom";`;
    expect(read(routes, imports)).toEqual(["/reports"]);
  });

  for (const [what, route, why] of [
    ["a path that is not a string", "<Route path={reports} element={<A />} />", "its path is not a string"],
    ["spread props", "<Route {...props} />", "it spreads its props"],
    ["an index route", "<Route index element={<A />} />", "it is an index route"],
    ["no path and nothing inside", "<Route element={<A />} />", "it has no path and no routes inside it"],
  ]) {
    test(`fail on ${what ?? ""}, naming the line`, () => {
      expect(() => read(`\n${route ?? ""}`)).toThrow(`App.tsx:2:1: the route test cannot read ${route ?? ""}: ${why ?? ""}.`);
    });
  }

  test("fail on a route element imported into <Routes>, naming the line", () => {
    const imports = `import { Route, Routes } from "react-router-dom"; import { BillingRoutes } from "./billing";`;
    expect(() => read(`<Route path="/a" element={<A />} />\n<BillingRoutes />`, imports)).toThrow(
      "App.tsx:2:1: the route test cannot read <BillingRoutes />: it is inside <Routes> but is not a <Route>.",
    );
  });

  for (const [what, routes, inside] of [
    ["an expression inside <Routes>", `<Route path="/a" element={<A />} />\n{billingRoutes}`, "Routes"],
    ["an element inside a <Route>", `<Route path="/a" element={<A />}>\n<BillingRoutes /></Route>`, "Route"],
    ["text inside <Routes>", `<Route path="/a" element={<A />} />\nbilling`, "Routes"],
  ]) {
    test(`fail on ${what ?? ""}, naming the line`, () => {
      expect(() => read(routes ?? "")).toThrow(/^App\.tsx:2:1: the route test cannot read /);
      expect(() => read(routes ?? "")).toThrow(`: it is inside <${inside ?? ""}> but is not a <Route>.`);
    });
  }

  test("fail when there is no route at all", () => {
    expect(() => read("")).toThrow("found no <Route path=...> of react-router-dom at all");
    expect(() => read(`<Route path="/a" element={<A />} />`, `import { Route } from "./mine";`)).toThrow(
      "found no <Route path=...> of react-router-dom at all",
    );
  });
});
