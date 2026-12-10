import { createFileRoute, Outlet } from "@tanstack/react-router";

import { useMe } from "@/ui/me-context";
import { PageHeader, SectionLayout, type SectionItem } from "@/ui/page";

// The agency's Settings: one section at a time, with the list of them beside it.
export const Route = createFileRoute("/_team/settings")({
  component: Settings,
});

function Settings() {
  const me = useMe();
  // A Member doesn't see Team.
  const items: SectionItem[] = [{ label: "Account", to: "/settings/account" }];
  if (me.role !== "member") items.push({ label: "Team", to: "/settings/team" });
  return (
    <>
      <PageHeader title="Settings" description="Your account and who's on the team." />
      <SectionLayout items={items}>
        <Outlet />
      </SectionLayout>
    </>
  );
}
