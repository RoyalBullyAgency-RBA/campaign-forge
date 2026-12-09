import { createFileRoute } from "@tanstack/react-router";

import { AccountPage } from "@/components/app/AgencyPages";

export const Route = createFileRoute("/_app/settings/account")({
  head: () => ({ meta: [{ title: "Account · Campaign Forge" }] }),
  component: AccountPage,
});
