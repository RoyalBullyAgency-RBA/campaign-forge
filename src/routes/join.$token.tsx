import { createFileRoute } from "@tanstack/react-router";

import { JoinPage } from "@/components/app/AuthPages";

export const Route = createFileRoute("/join/$token")({
  ssr: false,
  head: () => ({ meta: [{ title: "Join · Campaign Forge" }] }),
  component: Join,
});

function Join() {
  const { token } = Route.useParams();
  return <JoinPage token={token} />;
}
