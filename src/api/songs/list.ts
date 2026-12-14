import { useQuery } from "@tanstack/react-query";
import { listSongsFn } from "@/server/functions/songs";
import type { Song } from "@/types";
import { songKeys } from "./keys";

/** Loads an organization's songs, newest first. */
function fetchSongsByOrganization(orgId: string): Promise<Song[]> {
  return listSongsFn({ data: { organizationId: orgId } });
}

/** Query for an organization's songs, idle until the organization is known. */
function useGetSongsByOrganization(orgId?: string) {
  return useQuery({
    queryKey: orgId ? songKeys.list({ orgId }) : songKeys.lists(),
    queryFn: () => fetchSongsByOrganization(orgId as string),
    enabled: Boolean(orgId),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    retry: 2,
  });
}

export { fetchSongsByOrganization, useGetSongsByOrganization };
