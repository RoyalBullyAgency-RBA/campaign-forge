import { createFileRoute, redirect } from "@tanstack/react-router";

import { FIRST_PAGE } from "@/lib/next-page";

// The app starts at the Dashboard; the sign-in page catches whoever isn't signed in on the way.
export const Route = createFileRoute("/")({
  beforeLoad: () => {
    redirect({ href: FIRST_PAGE, throw: true });
  },
});
