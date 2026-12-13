import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";

const PUBLIC_PATHS = ["/login", "/reset-password", "/onboarding", "/join"];

/**
 * Sends a signed-in user with no organization to onboarding once per page load.
 * Call it above the route outlet so the one-time flag survives route changes.
 */
function useOnboardingRedirect() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const { user, isLoading, orgsLoading } = useAuth();

  // Make org resolution sticky for the session to avoid flicker on focus
  const [orgsReady, setOrgsReady] = useState(false);

  useEffect(() => {
    if (!user) {
      setOrgsReady(false);
      return;
    }

    if (!orgsLoading) {
      setOrgsReady(true);
    }
  }, [user, user?.id, orgsLoading]);

  const shouldShowOnboarding = useMemo(() => {
    const hasOrgId = Boolean(user?.organizationId);
    const orgCount = user?.organizations?.length ?? 0;

    return orgsReady && !hasOrgId && orgCount === 0;
  }, [orgsReady, user?.organizationId, user?.organizations?.length]);

  const hasRedirectedRef = useRef(false);

  useEffect(() => {
    if (isLoading || !user) {
      return;
    }

    if (
      orgsReady &&
      shouldShowOnboarding &&
      !hasRedirectedRef.current &&
      !PUBLIC_PATHS.includes(pathname)
    ) {
      hasRedirectedRef.current = true;
      navigate({ to: "/onboarding", replace: true });
    }
  }, [isLoading, user, orgsReady, shouldShowOnboarding, pathname, navigate]);
}

export { useOnboardingRedirect };
