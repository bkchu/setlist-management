import { InviteByEmailForm } from "@/components/organization/invite-by-email-form";
import { MemberList } from "@/components/organization/member-list";
import { PendingInviteList } from "@/components/organization/pending-invite-list";
import { ShareLinkRow } from "@/components/organization/share-link-row";
import { Skeleton } from "@/components/ui/skeleton";
import { useAuth } from "@/hooks/use-auth";
import { useTeam, useTeamActions } from "@/hooks/use-team";

const GROUP_LABEL = "text-label uppercase tracking-wide text-fg-dim";

/** Everything an owner does with the team: invite, share a link, and see who is on it and who has yet to accept. */
function OwnerTeam({ organizationId, userId }: { organizationId: string; userId: string }) {
  const team = useTeam(organizationId);
  const { removeMember } = useTeamActions(organizationId);

  return (
    <div className="flex flex-col gap-8">
      <InviteByEmailForm organizationId={organizationId} />
      <ShareLinkRow organizationId={organizationId} />
      {team.data ? (
        <>
          <div className="flex flex-col gap-2">
            <h3 className={GROUP_LABEL}>Members</h3>
            <MemberList
              members={team.data.members}
              currentUserId={userId}
              onRemove={(member) => removeMember.mutateAsync(member.userId)}
            />
          </div>
          {team.data.pendingInvites.length > 0 ? (
            <div className="flex flex-col gap-2">
              <h3 className={GROUP_LABEL}>Waiting to join</h3>
              <PendingInviteList
                organizationId={organizationId}
                invites={team.data.pendingInvites}
              />
            </div>
          ) : null}
        </>
      ) : (
        <TeamPlaceholder hasFailed={team.isError} />
      )}
    </div>
  );
}

/** What a member who is not an owner sees: who is on the team, and nothing to change. */
function MemberTeam({ organizationId, userId }: { organizationId: string; userId: string }) {
  const team = useTeam(organizationId);

  if (!team.data) {
    return <TeamPlaceholder hasFailed={team.isError} />;
  }

  return <MemberList members={team.data.members} currentUserId={userId} />;
}

/** Stands in for the member list while it loads, or says so when it could not be loaded. */
function TeamPlaceholder({ hasFailed }: { hasFailed: boolean }) {
  if (hasFailed) {
    return <p className="text-body text-fg-muted">Couldn't load the team. Reload to try again.</p>;
  }

  return (
    <div className="flex flex-col gap-2" aria-label="Loading team">
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-11 w-full" />
    </div>
  );
}

/** The Team section of Settings for the active organization, switched on the viewer's role. */
function TeamSection() {
  const { user } = useAuth();
  const organization = user?.organizations.find(
    (membership) => membership.organizationId === user.organizationId,
  );

  if (!user || !organization) {
    return null;
  }

  return (
    <section className="flex flex-col gap-4">
      <div>
        <h2 className="text-headline text-fg">Team</h2>
        <p className="mt-1 text-body text-fg-muted">
          {organization.role === "owner"
            ? `Invite people to ${organization.organizationName} and manage who is on it.`
            : `Everyone on ${organization.organizationName}.`}
        </p>
      </div>
      {organization.role === "owner" ? (
        <OwnerTeam organizationId={organization.organizationId} userId={user.id} />
      ) : (
        <MemberTeam organizationId={organization.organizationId} userId={user.id} />
      )}
    </section>
  );
}

export { TeamSection };
