import { randomBytes } from "node:crypto";
import { and, asc, eq, inArray, like } from "drizzle-orm";
import type { Database } from "@/db/client";
import { member, organization } from "@/db/schema";
import type { Auth } from "@/server/auth";
import { isUuid, parseRole, requireActor, requireMembership } from "./access";
import type { Actor, OrganizationRole } from "./access";
import { ServiceError } from "./errors";

type OrganizationSummary = {
  id: string;
  name: string;
  role: OrganizationRole;
  ownerId: string | null;
  createdAt: string;
};

const SLUG_BASE_MAX_LENGTH = 48;

function createSlug(name: string): string {
  const base = name
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, SLUG_BASE_MAX_LENGTH);

  return `${base || "organization"}-${randomBytes(4).toString("hex")}`;
}

async function loadOwnerIds(
  database: Database,
  organizationIds: string[],
): Promise<Map<string, string>> {
  const ownerIds = new Map<string, string>();

  if (organizationIds.length === 0) {
    return ownerIds;
  }

  const rows = await database
    .select({ organizationId: member.organizationId, userId: member.userId, role: member.role })
    .from(member)
    .where(and(inArray(member.organizationId, organizationIds), like(member.role, "%owner%")))
    .orderBy(asc(member.createdAt), asc(member.id));

  rows.forEach((row) => {
    if (parseRole(row.role) === "owner" && !ownerIds.has(row.organizationId)) {
      ownerIds.set(row.organizationId, row.userId);
    }
  });

  return ownerIds;
}

async function loadSummaries(
  database: Database,
  actor: Actor,
  organizationId?: string,
): Promise<OrganizationSummary[]> {
  requireActor(actor);

  const rows = await database
    .select({
      id: organization.id,
      name: organization.name,
      role: member.role,
      joinedAt: member.createdAt,
    })
    .from(member)
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(
      and(
        eq(member.userId, actor.userId),
        organizationId ? eq(member.organizationId, organizationId) : undefined,
      ),
    )
    .orderBy(asc(member.createdAt), asc(organization.createdAt), asc(organization.id));
  const ownerIds = await loadOwnerIds(
    database,
    rows.map((row) => row.id),
  );
  const summaries = new Map<string, OrganizationSummary>();

  rows.forEach((row) => {
    if (!summaries.has(row.id)) {
      summaries.set(row.id, {
        id: row.id,
        name: row.name,
        role: parseRole(row.role),
        ownerId: ownerIds.get(row.id) ?? null,
        createdAt: row.joinedAt.toISOString(),
      });
    }
  });

  return [...summaries.values()];
}

/** Lists the organizations the actor is a member of, the one they joined first at the top; nobody else's memberships are visible. */
async function listOrganizations(database: Database, actor: Actor): Promise<OrganizationSummary[]> {
  return loadSummaries(database, actor);
}

/** Returns one organization the actor is a member of, throwing `not_found` for a missing organization and for a non-member alike. */
async function getOrganization(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<OrganizationSummary> {
  const summaries = isUuid(input.organizationId)
    ? await loadSummaries(database, actor, input.organizationId)
    : [];

  if (summaries.length === 0) {
    requireActor(actor);

    throw new ServiceError("not_found", "Organization not found");
  }

  return summaries[0];
}

/** Tells whether the actor is a member of the organization; any signed-in user may ask and only learns about themselves. */
async function canAccessOrganization(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<boolean> {
  try {
    await requireMembership(database, actor, input.organizationId);

    return true;
  } catch (error) {
    if (error instanceof ServiceError && error.code === "forbidden") {
      return false;
    }

    throw error;
  }
}

/** Creates an organization owned by the actor; any signed-in user may create one. */
async function createOrganization(
  database: Database,
  auth: Auth,
  actor: Actor,
  input: { name: string },
): Promise<OrganizationSummary> {
  requireActor(actor);

  const name = typeof input.name === "string" ? input.name.trim() : "";

  if (!name) {
    throw new ServiceError("invalid", "Organization name is required");
  }

  const created = await auth.api.createOrganization({
    body: { name, slug: createSlug(name), userId: actor.userId },
  });

  if (!created) {
    throw new ServiceError("conflict", "Organization could not be created");
  }

  return getOrganization(database, actor, { organizationId: created.id });
}

export { canAccessOrganization, createOrganization, getOrganization, listOrganizations };
export type { OrganizationSummary };
