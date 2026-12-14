import { useCallback, useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { canAccessOrganizationFn, getOrganizationFn } from "@/server/functions/organizations";
import type { OrganizationSummary } from "@/server/services/organizations";

/** Answers whether the signed-in user belongs to an organization, from loaded memberships first and the server second. */
function useOrganizationAccess() {
  const { user } = useAuth();
  const [isLoading, setIsLoading] = useState(false);

  const hasLocalOrganizationAccess = useCallback(
    (organizationId: string): boolean =>
      Boolean(
        user?.organizations.some(
          (organization) => organization.organizationId === organizationId,
        ),
      ),
    [user],
  );

  const canAccessOrganization = async (organizationId: string): Promise<boolean> => {
    if (!user) {
      return false;
    }

    if (hasLocalOrganizationAccess(organizationId)) {
      return true;
    }

    setIsLoading(true);

    try {
      return await canAccessOrganizationFn({ data: { organizationId } });
    } catch (error) {
      console.error("Error checking organization access:", error);

      return false;
    } finally {
      setIsLoading(false);
    }
  };

  const getAccessibleOrganization = async (
    organizationId: string,
  ): Promise<OrganizationSummary | null> => {
    if (!user) {
      return null;
    }

    setIsLoading(true);

    try {
      return await getOrganizationFn({ data: { organizationId } });
    } catch (error) {
      console.error("Error fetching organization:", error);

      return null;
    } finally {
      setIsLoading(false);
    }
  };

  return {
    canAccessOrganization,
    getAccessibleOrganization,
    hasLocalOrganizationAccess,
    isLoading,
  };
}

export { useOrganizationAccess };
