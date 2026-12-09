// Where to go once signed in: the page someone asked for before they were sent to sign in.

/** The app's first page, where signing in goes when no page was asked for. */
export const FIRST_PAGE = "/dashboard";

/**
 * The page to go to after signing in. Only a path on this site is taken, never another site's
 * address (`//elsewhere.example`, `https://…`), so a link can't send someone away once they're in.
 */
export function nextPage(asked: string | undefined): string {
  if (!asked || !asked.startsWith("/") || asked.startsWith("//") || asked.startsWith("/\\")) {
    return FIRST_PAGE;
  }
  if (asked === "/sign-in" || asked.startsWith("/sign-in?")) return FIRST_PAGE;
  return asked;
}
