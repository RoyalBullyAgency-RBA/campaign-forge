import { createFileRoute, redirect } from "@tanstack/react-router";

// Settings opens on its first section.
export const Route = createFileRoute("/_team/settings/")({
  beforeLoad: () => {
    redirect({ to: "/settings/account", throw: true });
  },
});
