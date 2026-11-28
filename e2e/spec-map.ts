// Which app source each spec in the fake run covers, so the check runs again only the specs a change can affect
// (strict/e2e-specs.ts). A spec missing from it runs on every check, and the unit tests fail until it is added.
import type { SpecMap } from "../strict/e2e-specs.ts";

/** Each spec lists the pages it opens; what they import counts too. */
export const specMap: SpecMap = {
  shared: [
    // The app's shell: auth, routing, layout and the providers, short of the pages.
    "src/main.tsx",
    "index.html",
    "public/",
    ".env",
    "vite.config.ts",
    "tailwind.config.ts",
    "postcss.config.js",
    // The fake backend, the fixtures, the runner and its guard, and the Playwright config.
    "e2e/test.ts",
    "e2e/fake/",
    "e2e/seed.ts",
    "e2e/serve.ts",
    "e2e/causes-reporter.ts",
    "e2e/isolation/run.ts",
    "e2e/isolation/preload.ts",
    "playwright.config.ts",
    "e2e/spec-map.ts",
  ],
  specs: {
    "e2e/account.spec.ts": [
      "src/pages/user/JobsPage.tsx",
      "src/pages/user/SettingsPage.tsx",
      "src/pages/legal/DataDeletionPage.tsx",
      "src/pages/auth/LoginPage.tsx",
    ],
    "e2e/admin.spec.ts": ["src/pages/admin/"],
    "e2e/assets.spec.ts": [
      "src/pages/user/AssetsPage.tsx",
      "src/pages/user/StandaloneAssetDetailPage.tsx",
      "src/pages/user/DashboardPage.tsx",
    ],
    "e2e/auth.spec.ts": [
      "src/pages/auth/",
      "src/pages/user/DashboardPage.tsx",
      "src/pages/user/CampaignsPage.tsx",
      "src/pages/user/SettingsPage.tsx",
    ],
    "e2e/campaigns.spec.ts": [
      "src/pages/user/CampaignsPage.tsx",
      "src/pages/user/CampaignDetailPage.tsx",
      "src/pages/user/CampaignAssetDetailPage.tsx",
      "src/pages/user/CustomAssetDetailPage.tsx",
    ],
    // The signed-in run's edge-function guard, on a page that opens no route.
    "e2e/edge-function-fakes.spec.ts": [],
    "e2e/fake-backend.spec.ts": ["src/pages/user/AvatarsPage.tsx"],
    // Node's guard in the fake run, which opens no page.
    "e2e/isolation.spec.ts": [],
    "e2e/library.spec.ts": [
      "src/pages/user/DashboardPage.tsx",
      "src/pages/user/AvatarsPage.tsx",
      "src/pages/user/AvatarDetailPage.tsx",
      "src/pages/user/ProductsPage.tsx",
      "src/pages/user/ProductDetailPage.tsx",
      "src/pages/user/BrandKitPage.tsx",
      "src/pages/user/CampaignDetailPage.tsx",
    ],
    "e2e/proof.spec.ts": ["src/pages/auth/LoginPage.tsx"],
    "e2e/publishing.spec.ts": [
      "src/pages/user/PublishingPage.tsx",
      "src/pages/user/SettingsPage.tsx",
      "src/pages/user/CampaignAssetDetailPage.tsx",
    ],
    // It opens every route.
    "e2e/routes.spec.ts": ["src/pages/"],
    "e2e/smoke.spec.ts": ["src/pages/auth/LoginPage.tsx"],
    "e2e/team.spec.ts": [
      "src/pages/user/TeamPage.tsx",
      "src/pages/AcceptInvitePage.tsx",
      "src/pages/user/PeopleProfilesPage.tsx",
      "src/pages/user/PeopleProfileDetailPage.tsx",
      "src/pages/user/CampaignDetailPage.tsx",
      "src/pages/user/DashboardPage.tsx",
      "src/pages/auth/LoginPage.tsx",
    ],
  },
};
