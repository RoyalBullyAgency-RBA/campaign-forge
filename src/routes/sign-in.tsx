import { createFileRoute } from "@tanstack/react-router";

import { SignInPage } from "@/components/app/AuthPages";

export const Route = createFileRoute("/sign-in")({
  ssr: false,
  head: () => ({ meta: [{ title: "Sign in · Campaign Forge" }] }),
  component: SignInPage,
});
