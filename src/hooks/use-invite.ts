import { useCallback } from "react";
import { useQuery } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { useAuth } from "@/hooks/use-auth";
import { authClient } from "@/lib/auth-client";
import { lookUpInviteFn } from "@/server/functions/invites";
import type { AcceptedInvite } from "@/server/invite-plugin";

type JoinedOrganization = { userId: string; organizationId: string; message: string };

/** Loads what the holder of an invite secret may see; always asks the server, because the answer changes the moment the invite is used. */
function useInviteLookup(token: string) {
  return useQuery({
    queryKey: ["invite", token],
    queryFn: () => lookUpInviteFn({ data: { token } }),
    staleTime: 0,
    gcTime: 0,
    refetchOnMount: "always",
    retry: false,
  });
}

/** Accepts an emailed invite, which signs the visitor in; rejects with the server's message when the invite cannot be used. */
async function acceptInvite(body: { token: string; name?: string }): Promise<AcceptedInvite> {
  const { data, error } = await authClient.$fetch<AcceptedInvite>("/invite/accept", {
    method: "POST",
    body,
  });

  if (error || !data) {
    throw new Error(error?.message || "Couldn't accept the invite");
  }

  return data;
}

/**
 * Returns a function that opens the app on an organization the visitor just joined.
 * It goes home only after the session and organizations have loaded; the page that calls it is unmounted while they load, so nothing may wait on that page's state.
 */
function useEnterOrganization() {
  const { showOrganization } = useAuth();
  const navigate = useNavigate();

  return useCallback(
    async (joined: JoinedOrganization) => {
      await showOrganization(joined);
      toast.success(joined.message);
      await navigate({ to: "/", replace: true });
    },
    [showOrganization, navigate],
  );
}

export { acceptInvite, useEnterOrganization, useInviteLookup };
