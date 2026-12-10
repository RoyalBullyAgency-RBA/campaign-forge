import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";

import { clientList } from "@/functions/clients";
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
  // The switcher and the agency's pages list every client. Only a teammate may read them.
  loader: ({ context }) => (context.who.signedIn && context.who.me ? clientList() : null),
  component: Team,
});

function Team() {
  const { who } = Route.useRouteContext();
  const clients = Route.useLoaderData();
  // Nobody signed out gets here: beforeLoad sent them to sign in.
  const me = who.signedIn ? who.me : null;
  if (!who.signedIn || !me || !clients) return <NotOnTeam />;
  return (
    <Frame me={me} clients={clients} sidebarShown={who.sidebarShown} timeZone={who.timeZone}>
      <Outlet />
    </Frame>
  );
}
