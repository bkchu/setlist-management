import { and, asc, eq, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { invites, member, user } from "@/db/schema";
import { isUuid, parseRole, requireMembership } from "./access";
import type { Actor, OrganizationRole } from "./access";
import { ServiceError } from "./errors";
import { toEmailInvite } from "./invites";
import type { EmailInvite } from "./invites";

type TeamMember = {
  userId: string;
  name: string;
  email: string;
  role: OrganizationRole;
  joinedAt: string;
};

type Team = {
  members: TeamMember[];
  /** Invites nobody has accepted yet, expired ones included; empty unless the reader is an owner. */
  pendingInvites: EmailInvite[];
};

const MANAGER_ROLES: OrganizationRole[] = ["owner"];

/** Lists an organization's members for any of its members, and its pending invites for an owner. */
async function listTeam(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<Team> {
  const { role } = await requireMembership(database, actor, input.organizationId);
  const memberRows = await database
    .select({
      userId: member.userId,
      name: user.name,
      email: user.email,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.organizationId, input.organizationId))
    .orderBy(asc(member.createdAt), asc(member.id));
  const members = new Map<string, TeamMember>();

  memberRows.forEach((row) => {
    if (!members.has(row.userId)) {
      members.set(row.userId, {
        ...row,
        role: parseRole(row.role),
        joinedAt: row.joinedAt.toISOString(),
      });
    }
  });

  if (!MANAGER_ROLES.includes(role)) {
    return { members: [...members.values()], pendingInvites: [] };
  }

  const inviteRows = await database
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.organizationId, input.organizationId),
        eq(invites.kind, "email"),
        isNull(invites.acceptedAt),
      ),
    )
    .orderBy(asc(invites.sentAt), asc(invites.id));
  const memberEmails = new Set(
    [...members.values()].map((teamMember) => teamMember.email.toLowerCase()),
  );

  return {
    members: [...members.values()],
    // Someone already on the team can ask for an invite from the share link; it signs them in and adds nobody.
    pendingInvites: inviteRows
      .map(toEmailInvite)
      .filter((invite) => !memberEmails.has(invite.email)),
  };
}

/**
 * Takes a member out of the organization; only an owner may, and never themselves.
 * Every server call reads the member table, so the removed person's very next request is refused.
 */
async function removeMember(
  database: Database,
  actor: Actor,
  input: { organizationId: string; userId: string },
): Promise<void> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  // An owner is the one calling, so refusing self-removal also keeps the last owner in place.
  if (input.userId === actor.userId) {
    throw new ServiceError("invalid", "You can't remove yourself from the team");
  }

  const removed = isUuid(input.userId)
    ? await database
        .delete(member)
        .where(
          and(eq(member.organizationId, input.organizationId), eq(member.userId, input.userId)),
        )
        .returning({ id: member.id })
    : [];

  if (removed.length === 0) {
    throw new ServiceError("not_found", "Member not found");
  }
}

export { listTeam, removeMember };
export type { Team, TeamMember };
