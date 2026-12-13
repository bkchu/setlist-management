import { randomBytes } from "node:crypto";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import type { Database } from "@/db/client";
import { joinCodes, organization, user } from "@/db/schema";
import type { Auth } from "@/server/auth";
import { isUuid, requireActor, requireMembership, requireRowMembership } from "./access";
import type { Actor, OrganizationRole } from "./access";
import { ServiceError } from "./errors";
import { canAccessOrganization } from "./organizations";

type JoinCode = {
  id: string;
  organizationId: string;
  code: string;
  createdBy: string;
  createdAt: string;
  expiresAt: string;
  usedAt?: string;
  /** What the invite list prints for the redeemer: their name, else their email, else their user id. */
  usedBy?: string;
  usedByName?: string;
  usedByEmail?: string;
};

type JoinCodeValidation = {
  isValid: boolean;
  organizationId?: string;
  organizationName?: string;
  isExpired?: boolean;
  isUsed?: boolean;
  expiresAt?: string;
  usedAt?: string;
};

type JoinCodeRedemption = {
  organizationId: string;
  organizationName: string;
  alreadyMember: boolean;
};

type JoinCodeRow = typeof joinCodes.$inferSelect;
type Redeemer = { name: string; email: string } | null;

const MANAGER_ROLES: OrganizationRole[] = ["owner"];
const CODE_LENGTH = 8;
// 32 symbols, so one random byte maps to a symbol with no modulo bias; 0, O, 1 and I are left out.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const DEFAULT_EXPIRY_HOURS = 24;
const MAX_EXPIRY_HOURS = 30 * 24;
const MAX_GENERATE_ATTEMPTS = 5;
const MILLISECONDS_PER_HOUR = 60 * 60 * 1000;

function generateCode(): string {
  return [...randomBytes(CODE_LENGTH)]
    .map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length])
    .join("");
}

function normalizeCode(code: unknown): string {
  return typeof code === "string" ? code.trim().toUpperCase() : "";
}

function toJoinCode(row: JoinCodeRow, redeemer: Redeemer): JoinCode {
  return {
    id: row.id,
    organizationId: row.organizationId,
    code: row.code,
    createdBy: row.createdBy,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    usedAt: row.usedAt?.toISOString(),
    usedBy: redeemer?.name || redeemer?.email || row.usedBy || undefined,
    usedByName: redeemer?.name || undefined,
    usedByEmail: redeemer?.email || undefined,
  };
}

async function findByCode(database: Database, code: string) {
  if (!code) {
    return undefined;
  }

  const [row] = await database
    .select({ joinCode: joinCodes, organizationName: organization.name })
    .from(joinCodes)
    .innerJoin(organization, eq(joinCodes.organizationId, organization.id))
    .where(eq(joinCodes.code, code));

  return row;
}

/** Lists an organization's invite codes, newest first, with who redeemed each; any member may read them. */
async function listJoinCodes(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<JoinCode[]> {
  await requireMembership(database, actor, input.organizationId);

  const rows = await database
    .select({ joinCode: joinCodes, redeemerName: user.name, redeemerEmail: user.email })
    .from(joinCodes)
    .leftJoin(user, eq(joinCodes.usedBy, user.id))
    .where(eq(joinCodes.organizationId, input.organizationId))
    .orderBy(desc(joinCodes.createdAt), desc(joinCodes.id));

  return rows.map((row) =>
    toJoinCode(
      row.joinCode,
      row.redeemerEmail === null
        ? null
        : { name: row.redeemerName ?? "", email: row.redeemerEmail },
    ),
  );
}

/** Creates a single-use invite code that expires after `expiresInHours` (24 by default); only the organization's owner may. */
async function createJoinCode(
  database: Database,
  actor: Actor,
  input: { organizationId: string; expiresInHours?: number },
): Promise<JoinCode> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  const expiresInHours = input.expiresInHours || DEFAULT_EXPIRY_HOURS;

  if (
    !Number.isFinite(expiresInHours) ||
    expiresInHours <= 0 ||
    expiresInHours > MAX_EXPIRY_HOURS
  ) {
    throw new ServiceError(
      "invalid",
      `Expiry must be between 1 hour and ${MAX_EXPIRY_HOURS} hours`,
    );
  }

  const expiresAt = new Date(Date.now() + expiresInHours * MILLISECONDS_PER_HOUR);

  for (let attempt = 0; attempt < MAX_GENERATE_ATTEMPTS; attempt += 1) {
    const [created] = await database
      .insert(joinCodes)
      .values({
        code: generateCode(),
        organizationId: input.organizationId,
        createdBy: actor.userId,
        expiresAt,
      })
      .onConflictDoNothing({ target: joinCodes.code })
      .returning();

    if (created) {
      return toJoinCode(created, null);
    }
  }

  throw new ServiceError("conflict", "Could not generate a unique invite code, try again");
}

/** Deletes an invite code, used or not; only the organization's owner may, and a non-member gets `not_found`. */
async function revokeJoinCode(
  database: Database,
  actor: Actor,
  input: { joinCodeId: string },
): Promise<void> {
  const [row] = isUuid(input.joinCodeId)
    ? await database
        .select({ organizationId: joinCodes.organizationId })
        .from(joinCodes)
        .where(eq(joinCodes.id, input.joinCodeId))
    : [];

  await requireRowMembership(
    database,
    actor,
    row?.organizationId,
    "Invite code not found",
    MANAGER_ROLES,
  );

  await database.delete(joinCodes).where(eq(joinCodes.id, input.joinCodeId));
}

/** Reports whether an invite code can still be redeemed and, only then, which organization it opens; needs no sign-in. */
async function validateJoinCode(
  database: Database,
  input: { code: string },
): Promise<JoinCodeValidation> {
  const found = await findByCode(database, normalizeCode(input.code));

  if (!found) {
    return { isValid: false };
  }

  const { joinCode, organizationName } = found;
  const isExpired = joinCode.expiresAt.getTime() <= Date.now();
  const isUsed = joinCode.usedAt !== null;
  const isValid = !isExpired && !isUsed;

  return {
    isValid,
    organizationId: isValid ? joinCode.organizationId : undefined,
    organizationName: isValid ? organizationName : undefined,
    isExpired,
    isUsed,
    expiresAt: joinCode.expiresAt.toISOString(),
    usedAt: joinCode.usedAt?.toISOString(),
  };
}

/** Adds the actor to the code's organization as a member and spends the code; any signed-in user holding an unused, unexpired code may. */
async function redeemJoinCode(
  database: Database,
  auth: Auth,
  actor: Actor,
  input: { code: string },
): Promise<JoinCodeRedemption> {
  requireActor(actor);

  const found = await findByCode(database, normalizeCode(input.code));

  if (!found) {
    throw new ServiceError("not_found", "Invalid or expired invite code");
  }

  const { joinCode, organizationName } = found;
  const redemption = { organizationId: joinCode.organizationId, organizationName };
  const isMember = () =>
    canAccessOrganization(database, actor, { organizationId: joinCode.organizationId });

  if (await isMember()) {
    return { ...redemption, alreadyMember: true };
  }

  const now = new Date();

  if (joinCode.expiresAt.getTime() <= now.getTime()) {
    throw new ServiceError("invalid", "This invite code has expired");
  }

  // One conditional UPDATE is the whole check-and-mark: of two concurrent redeemers only one gets a row back.
  const [claimed] = await database
    .update(joinCodes)
    .set({ usedAt: now, usedBy: actor.userId })
    .where(
      and(eq(joinCodes.id, joinCode.id), isNull(joinCodes.usedAt), gt(joinCodes.expiresAt, now)),
    )
    .returning({ id: joinCodes.id });

  if (!claimed) {
    throw new ServiceError(
      "conflict",
      "This invite code has already been used. Please request a new one.",
    );
  }

  try {
    await auth.api.addMember({
      body: { userId: actor.userId, organizationId: joinCode.organizationId, role: "member" },
    });
  } catch (error) {
    await database
      .update(joinCodes)
      .set({ usedAt: null, usedBy: null })
      .where(and(eq(joinCodes.id, joinCode.id), eq(joinCodes.usedBy, actor.userId)));

    if (await isMember()) {
      return { ...redemption, alreadyMember: true };
    }

    throw error;
  }

  return { ...redemption, alreadyMember: false };
}

export { createJoinCode, listJoinCodes, redeemJoinCode, revokeJoinCode, validateJoinCode };
export type { JoinCode, JoinCodeRedemption, JoinCodeValidation };
