import { createFileRoute } from "@tanstack/react-router";

import { clientProfile } from "@/functions/clients";
import { noSuchClient } from "@/ui/no-such-client";

// Every page of one client. The frame finds the client from this route's address, and shows
// that client's pages in the sidebar and its name in the switcher. This route finds the client
// once for every one of its pages, and only for a teammate: an account that isn't on the team is
// told so by the frame, on a client's address as on any other, so it never reads whether the
// client is there.
export const Route = createFileRoute("/_team/clients/$client")({
  beforeLoad: async ({ context, params }) => {
    if (!context.who.signedIn || !context.who.me) return { page: null };
    const page = await clientProfile({ data: { id: params.client } });
    if (!page) noSuchClient();
    return { page };
  },
});
