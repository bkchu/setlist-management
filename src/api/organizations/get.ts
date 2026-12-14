import { useQuery } from "@tanstack/react-query";
import { organizationKeys } from "@/api/organizations/keys";
import { useAuth } from "@/hooks/use-auth";
import { listOrganizationsFn } from "@/server/functions/organizations";
import type { OrganizationSummary } from "@/server/services/organizations";

type UserAccessibleOrganizationRow = OrganizationSummary;

/** Reads the signed-in user's organizations from the same cache entry the auth provider fills. */
function useUserOrganizations() {
  const { user } = useAuth();

  return useQuery({
    queryKey: organizationKeys.list(user?.id),
    enabled: !!user?.id,
    staleTime: 5 * 60 * 1000,
    gcTime: 10 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
    refetchOnMount: false,
    retry: 2,
    queryFn: (): Promise<UserAccessibleOrganizationRow[]> => listOrganizationsFn(),
  });
}

export { useUserOrganizations };
export type { UserAccessibleOrganizationRow };
