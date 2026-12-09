import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/clients/$clientId/")({
  beforeLoad: ({ params }) => {
    redirect({ to: "/clients/$clientId/profile", params, throw: true });
  },
});
