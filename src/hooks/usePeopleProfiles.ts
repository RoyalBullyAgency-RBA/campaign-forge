import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import {
  fetchConnectionStatus,
  fetchPeopleProfileDetail,
  fetchPeopleProfiles,
  type PeopleConnectionStatus,
} from "@/lib/peopleProfilesApi";

/**
 * Every key is scoped to the active team id, so switching teams swaps to a
 * different cache entry instead of briefly rendering the previous team's data.
 */
export function usePeopleConnection() {
  const { activeTeamId } = useAuth();
  return useQuery({
    queryKey: ["people-connection", activeTeamId],
    enabled: !!activeTeamId,
    staleTime: 15_000,
    retry: 1,
    queryFn: (): Promise<PeopleConnectionStatus> => fetchConnectionStatus(activeTeamId!),
  });
}

export function usePeopleProfilesList(connectionStatus: string | null | undefined, ready: boolean) {
  const { activeTeamId } = useAuth();
  return useQuery({
    queryKey: ["people-profiles", activeTeamId, connectionStatus ?? null],
    enabled: !!activeTeamId && ready,
    retry: 1,
    queryFn: () => fetchPeopleProfiles(activeTeamId!, connectionStatus),
  });
}

export function usePeopleProfileDetail(
  profileId: string | undefined,
  connectionStatus: string | null | undefined,
  ready: boolean,
) {
  const { activeTeamId } = useAuth();
  return useQuery({
    queryKey: ["people-profile", activeTeamId, profileId, connectionStatus ?? null],
    enabled: !!activeTeamId && !!profileId && ready,
    retry: 1,
    queryFn: () => fetchPeopleProfileDetail(profileId!, connectionStatus),
  });
}
