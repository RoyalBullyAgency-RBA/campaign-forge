// The screens' view of the data: cached reads, and writes that refresh what they change.
import { useMutation, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useEffect } from "react";

import * as clients from "./clients";
import * as team from "./team";
import * as voices from "./voices";

export const keys = {
  me: ["me"],
  clients: ["clients"],
  client: (id: string) => ["clients", id],
  team: ["team"],
  invites: ["invites"],
  voices: ["voices"],
  files: (paths: string[]) => ["files", ...paths],
};

/** Who's signed in. Refreshes on sign-in and sign-out. */
export function useMe() {
  const qc = useQueryClient();
  useEffect(() => team.onAuthChange(() => void qc.invalidateQueries({ queryKey: keys.me })), [qc]);
  return useQuery({ queryKey: keys.me, queryFn: team.getMe, staleTime: 60_000 });
}

export const useClients = () => useQuery({ queryKey: keys.clients, queryFn: clients.listClients });

export const useClient = (id: string) =>
  useQuery({ queryKey: keys.client(id), queryFn: () => clients.getClient(id) });

export const useTeam = () => useQuery({ queryKey: keys.team, queryFn: team.getTeam });

export const useInvites = () => useQuery({ queryKey: keys.invites, queryFn: team.getInvites });

export const useVoices = () =>
  useQuery({ queryKey: keys.voices, queryFn: voices.getVoices, staleTime: 5 * 60_000 });

/** Links for showing stored images, by storage path. */
export function useFileUrls(paths: string[]) {
  return useQuery({
    queryKey: keys.files(paths),
    queryFn: () => clients.fileUrls(paths),
    enabled: paths.length > 0,
    staleTime: 30 * 60_000,
  });
}

/**
 * A write that, once it succeeds, refreshes `refresh`, then calls `onSuccess`. Failures go to the
 * app's error toast. Unlike React Query's own `mutate`, `onSuccess` runs even when the refresh
 * removed the component that started the write (deleting the thing on screen does that).
 */
export function useWrite<A extends unknown[], R>(
  write: (...args: A) => Promise<R>,
  refresh: (...args: A) => QueryKey[],
) {
  const qc = useQueryClient();
  const m = useMutation({
    mutationFn: (args: A) => write(...args),
    onSuccess: async (_result, args) => {
      await Promise.all(refresh(...args).map((queryKey) => qc.invalidateQueries({ queryKey })));
    },
  });
  // The promise settles when the write and its refresh are over, so a button that returns it
  // from onClick stays off until then. It never rejects: the error toast already showed why.
  // `onSuccess` may itself return a promise, such as a second write: that one is waited for too.
  const mutate = (args: A, then?: { onSuccess?: (result: R) => unknown }): Promise<void> =>
    m.mutateAsync(args).then(
      async (result) => {
        await then?.onSuccess?.(result);
      },
      () => undefined,
    );
  return { isPending: m.isPending, mutate };
}

export { clients, team, voices };
