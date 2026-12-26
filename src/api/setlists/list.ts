import { useQuery } from "@tanstack/react-query";
import { refreshOnReturn } from "@/api/refresh-on-return";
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
    ...refreshOnReturn,
    gcTime: 30 * 60 * 1000,
    retry: 2,
  });
}

export { fetchSetlistsByOrganization, useGetSetlistsByOrganization };
