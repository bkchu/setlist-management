import { and, eq } from "drizzle-orm";
import type { DatabaseOrTransaction } from "@/db/client";
import { member } from "@/db/schema";
import { ServiceError } from "./errors";

type Actor = { userId: string };
type OrganizationRole = "owner" | "admin" | "member";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROLES_BY_RANK: OrganizationRole[] = ["owner", "admin", "member"];

/** Tells whether a value can be compared against a uuid column without Postgres rejecting the query. */
function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_PATTERN.test(value);
}

/** Reduces a stored member role to the highest known role it grants. */
function parseRole(storedRole: string): OrganizationRole {
  // Better Auth stores several roles on one member as a comma-separated list.
  const granted = storedRole.split(",").map((role) => role.trim());

  return ROLES_BY_RANK.find((role) => granted.includes(role)) ?? "member";
}

/** Throws `unauthorized` unless the actor carries a usable user id. */
function requireActor(actor: Actor): void {
  if (!isUuid(actor?.userId)) {
    throw new ServiceError("unauthorized", "You must be signed in");
  }
}

async function findRole(
  database: DatabaseOrTransaction,
  actor: Actor,
  organizationId: string,
): Promise<OrganizationRole | undefined> {
  requireActor(actor);

  if (!isUuid(organizationId)) {
    return undefined;
  }

  const rows = await database
    .select({ role: member.role })
    .from(member)
    .where(and(eq(member.organizationId, organizationId), eq(member.userId, actor.userId)));
  const roles = rows.map((row) => parseRole(row.role));

  return ROLES_BY_RANK.find((role) => roles.includes(role));
}

/** Returns the actor's role in the organization, throwing `forbidden` when they are not a member or lack an allowed role. */
async function requireMembership(
  database: DatabaseOrTransaction,
  actor: Actor,
  organizationId: string,
  allowedRoles?: OrganizationRole[],
): Promise<{ role: OrganizationRole }> {
  const role = await findRole(database, actor, organizationId);

  if (!role) {
    throw new ServiceError("forbidden", "You are not a member of this organization");
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    throw new ServiceError("forbidden", "Your role does not allow this action");
  }

  return { role };
}

/** Checks membership for a row found by id, throwing `not_found` for a missing row and for a non-member so existence never leaks. */
async function requireRowMembership(
  database: DatabaseOrTransaction,
  actor: Actor,
  organizationId: string | undefined,
  notFoundMessage: string,
  allowedRoles?: OrganizationRole[],
): Promise<{ role: OrganizationRole }> {
  requireActor(actor);

  const role = organizationId ? await findRole(database, actor, organizationId) : undefined;

  if (!role) {
    throw new ServiceError("not_found", notFoundMessage);
  }

  if (allowedRoles && !allowedRoles.includes(role)) {
    throw new ServiceError("forbidden", "Your role does not allow this action");
  }

  return { role };
}

/** Lists the ids of every organization the actor belongs to, for checks that span several organizations in one query. */
async function listMemberOrganizationIds(
  database: DatabaseOrTransaction,
  actor: Actor,
): Promise<Set<string>> {
  requireActor(actor);

  const rows = await database
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, actor.userId));

  return new Set(rows.map((row) => row.organizationId));
}

export {
  isUuid,
  listMemberOrganizationIds,
  parseRole,
  requireActor,
  requireMembership,
  requireRowMembership,
};
export type { Actor, OrganizationRole };
