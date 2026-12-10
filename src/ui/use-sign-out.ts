import { useRouter } from "@tanstack/react-router";

import { signOut } from "@/functions/session";

/** Signs out, then shows the sign-in page. */
export function useSignOut() {
  const router = useRouter();
  return async () => {
    await signOut();
    await router.navigate({ to: "/sign-in" });
  };
}
