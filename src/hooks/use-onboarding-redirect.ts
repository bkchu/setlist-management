import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { useAuth } from "@/hooks/use-auth";

const PUBLIC_ROOTS = ["/login", "/reset-password", "/onboarding", "/join", "/invite"];

/** Tells whether a path is one a signed-in user without an organization may stay on, such as `/invite/<token>`. */
function isPublicPath(pathname: string): boolean {
  return PUBLIC_ROOTS.some((root) => pathname === root || pathname.startsWith(`${root}/`));
}

/**
 * Sends a signed-in user with no organization to onboarding once per page load.
 * Call it above the route outlet so the one-time flag survives route changes.
 */
function useOnboardingRedirect() {
  const pathname = useLocation({ select: (location) => location.pathname });
  const navigate = useNavigate();
  const { user, isLoading, orgsLoading } = useAuth();

  // Sticky per user so a refetch on focus cannot flicker, and reset when the user changes so one user's answer never stands in for the next.
  const [readyUserId, setReadyUserId] = useState<string>();
  const userId = user?.id;
  const orgsReady = Boolean(userId) && readyUserId === userId;

  useEffect(() => {
    if (!userId) {
      setReadyUserId(undefined);
      return;
    }

    if (!orgsLoading) {
      setReadyUserId(userId);
    }
  }, [userId, orgsLoading]);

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
      !isPublicPath(pathname)
    ) {
      hasRedirectedRef.current = true;
      navigate({ to: "/onboarding", replace: true });
    }
  }, [isLoading, user, orgsReady, shouldShowOnboarding, pathname, navigate]);
}

export { isPublicPath, useOnboardingRedirect };
