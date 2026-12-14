import { useQuery } from "@tanstack/react-query";
import { listSetlistsFn } from "@/server/functions/setlists";
import type { Setlist } from "@/types";
import { setlistKeys } from "./keys";

/** Loads an organization's setlists, latest date first. */
function fetchSetlistsByOrganization(orgId: string): Promise<Setlist[]> {
  return listSetlistsFn({ data: { organizationId: orgId } });
}

/** Query for an organization's setlists, idle until the organization is known. */
function useGetSetlistsByOrganization(orgId?: string) {
  return useQuery({
    queryKey: orgId ? setlistKeys.list({ orgId }) : setlistKeys.lists(),
    queryFn: () => fetchSetlistsByOrganization(orgId as string),
    enabled: Boolean(orgId),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
    retry: 2,
  });
}

export { fetchSetlistsByOrganization, useGetSetlistsByOrganization };
