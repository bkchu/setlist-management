import { useQuery } from "@tanstack/react-query";
import { refreshOnReturn } from "@/api/refresh-on-return";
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
    ...refreshOnReturn,
    gcTime: 30 * 60 * 1000,
    retry: 2,
  });
}

export { fetchSongsByOrganization, useGetSongsByOrganization };
