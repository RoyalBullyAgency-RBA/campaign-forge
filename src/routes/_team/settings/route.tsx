import { createFileRoute, Outlet } from "@tanstack/react-router";

import { PageHeader, SectionLayout } from "@/ui/page";

// The agency's Settings: one section at a time, with the list of them beside it.
export const Route = createFileRoute("/_team/settings")({
  component: Settings,
});

function Settings() {
  return (
    <>
      <PageHeader title="Settings" description="Your account and who's on the team." />
      <SectionLayout items={[{ label: "Account", to: "/settings/account" }]}>
        <Outlet />
      </SectionLayout>
    </>
  );
}
