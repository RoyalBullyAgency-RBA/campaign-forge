// The one way to read queries again after a change. Lint fails invalidateQueries and
// refetchQueries anywhere else.
import type { QueryClient, QueryKey } from "@tanstack/react-query";

/**
 * Reads these queries again, after something changed what they show. A read already on its way
 * is dropped first: it may have asked before the change landed, and TanStack Query answers a
 * refresh with that read when the query has never loaded, so the page would show what was there
 * before the change and nothing would read it again.
 */
export async function refreshed(queryClient: QueryClient, keys: QueryKey[]): Promise<void> {
  await Promise.all(
    keys.map(async (queryKey) => {
      await queryClient.cancelQueries({ queryKey });
      await queryClient.invalidateQueries({ queryKey });
    }),
  );
}
