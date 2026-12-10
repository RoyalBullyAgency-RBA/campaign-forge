import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { whoAmI } from "@/functions/session";
import { Frame, NotOnTeam } from "@/ui/frame";

// Every page of the app is inside this one. Nobody signed out gets past it to any of them, and an
// account that isn't on the team sees only that it isn't.
export const Route = createFileRoute("/_team")({
  beforeLoad: async ({ location }) => {
    const who = await whoAmI();
    if (!who.signedIn) redirect({ to: "/sign-in", search: { next: location.href }, throw: true });
    return { who };
  },
  component: Team,
});

function Team() {
  const { who } = Route.useRouteContext();
  // Nobody signed out gets here: beforeLoad sent them to sign in.
  const me = who.signedIn ? who.me : null;
  if (!who.signedIn || !me) return <NotOnTeam />;
  return (
    <Frame me={me} sidebarShown={who.sidebarShown} timeZone={who.timeZone}>
      <Outlet />
    </Frame>
  );
}
