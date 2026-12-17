import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  cancelInviteFn,
  createOrResetShareLinkFn,
  disableShareLinkFn,
  getShareLinkFn,
  inviteByEmailFn,
  resendInviteFn,
} from "@/server/functions/invites";
import { listTeamFn, removeMemberFn } from "@/server/functions/team";
import type { LinkInvite } from "@/server/services/invites";

const teamKeys = {
  list: (organizationId: string) => ["team", organizationId, "list"] as const,
  shareLink: (organizationId: string) => ["team", organizationId, "shareLink"] as const,
};

/** Loads an organization's members and, for an owner, its pending invites. */
function useTeam(organizationId: string) {
  return useQuery({
    queryKey: teamKeys.list(organizationId),
    queryFn: () => listTeamFn({ data: { organizationId } }),
    // People join from their own devices, so a cached list is never trusted when the section opens.
    refetchOnMount: "always",
  });
}

/** Loads the organization's share link, or null when it is off; only an owner may ask. */
function useShareLink(organizationId: string) {
  return useQuery({
    queryKey: teamKeys.shareLink(organizationId),
    queryFn: () => getShareLinkFn({ data: { organizationId } }),
  });
}

/** Returns the owner's team actions; each one refreshes the list it changes. */
function useTeamActions(organizationId: string) {
  const queryClient = useQueryClient();
  const refreshTeam = () =>
    queryClient.invalidateQueries({ queryKey: teamKeys.list(organizationId) });
  const setShareLink = (link: LinkInvite | null) =>
    queryClient.setQueryData(teamKeys.shareLink(organizationId), link);

  return {
    inviteByEmail: useMutation({
      mutationFn: (emails: string[]) => inviteByEmailFn({ data: { organizationId, emails } }),
      onSuccess: refreshTeam,
    }),
    resendInvite: useMutation({
      mutationFn: (inviteId: string) => resendInviteFn({ data: { inviteId } }),
      onSuccess: refreshTeam,
    }),
    cancelInvite: useMutation({
      mutationFn: (inviteId: string) => cancelInviteFn({ data: { inviteId } }),
      onSuccess: refreshTeam,
    }),
    removeMember: useMutation({
      mutationFn: (userId: string) => removeMemberFn({ data: { organizationId, userId } }),
      onSuccess: refreshTeam,
    }),
    resetShareLink: useMutation({
      mutationFn: () => createOrResetShareLinkFn({ data: { organizationId } }),
      onSuccess: setShareLink,
    }),
    disableShareLink: useMutation({
      mutationFn: () => disableShareLinkFn({ data: { organizationId } }),
      onSuccess: () => setShareLink(null),
    }),
  };
}

export { useShareLink, useTeam, useTeamActions };
