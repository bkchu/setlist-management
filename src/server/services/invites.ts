import { createHash, randomBytes } from "node:crypto";
import { and, count, eq, gt, isNull, sql } from "drizzle-orm";
import type { Database, Transaction } from "@/db/client";
import { invites, member, organization, user } from "@/db/schema";
import { sendEmail } from "@/server/email";
import { INVITE_TTL_DAYS, buildInviteEmail } from "@/server/email-templates";
import {
  isUuid,
  requireActor,
  requireMembership,
  requireRowMembership,
} from "./access";
import type { Actor, OrganizationRole } from "./access";
import { ServiceError } from "./errors";

type EmailInvite = {
  kind: "email";
  id: string;
  organizationId: string;
  email: string;
  /** The name the invitee typed on the share-link page; an owner's invite carries none. */
  name: string | null;
  sentAt: string;
  expiresAt: string;
};

type LinkInvite = {
  kind: "link";
  id: string;
  organizationId: string;
  token: string;
  createdBy: string;
  createdAt: string;
};

type Invite = EmailInvite | LinkInvite;

type ResolvedInvite =
  | {
      status: "ready";
      invite: Invite;
      organizationName: string;
      inviterName: string;
    }
  | { status: "accepted" }
  | { status: "expired" }
  | { status: "not_found" };

/** What a visitor who opens an invite sees. */
type InviteLookup =
  | {
      status: "ready";
      kind: "email";
      organizationName: string;
      inviterName: string;
      maskedEmail: string;
      needsName: boolean;
    }
  | {
      status: "ready";
      kind: "link";
      organizationName: string;
      inviterName: string;
    }
  | { status: "accepted" }
  | { status: "expired" }
  | { status: "not_found" };

type InviteByEmailResult = {
  email: string;
  outcome: "sent" | "already_member" | "invalid" | "failed";
};

type LinkJoin = {
  organizationId: string;
  organizationName: string;
  alreadyMember: boolean;
};

type InviteRow = typeof invites.$inferSelect;

const MANAGER_ROLES: OrganizationRole[] = ["owner"];
const TOKEN_BYTES = 24;
const MILLISECONDS_PER_MINUTE = 60 * 1000;
const MILLISECONDS_PER_HOUR = 60 * MILLISECONDS_PER_MINUTE;
const INVITE_TTL_MILLISECONDS = INVITE_TTL_DAYS * 24 * MILLISECONDS_PER_HOUR;
const MAX_EMAILS_PER_REQUEST = 50;
const MAX_NAME_LENGTH = 100;
const LINK_REQUESTS_PER_HOUR = 20;
const ORGANIZATION_INVITES_PER_HOUR = 100;
const LINK_RESEND_COOLDOWN_MILLISECONDS = 5 * MILLISECONDS_PER_MINUTE;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// The same predicates as the partial unique indexes, which is what lets ON CONFLICT pick them.
const IS_PENDING_EMAIL = sql`kind = 'email' AND accepted_at IS NULL`;
const IS_LINK = sql`kind = 'link'`;

/** Makes the secret that goes in an invite URL: 24 random bytes, which is past guessing. */
function generateToken(): string {
  return randomBytes(TOKEN_BYTES).toString("base64url");
}

/** Hashes a secret for storage and lookup, so a copy of the database cannot be turned back into working links. */
function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Trims and lower-cases an address so one mailbox never gets two invites; anything that is not a string becomes empty. */
function normalizeEmail(email: unknown): string {
  return typeof email === "string" ? email.trim().toLowerCase() : "";
}

/** Hides all but the first character of the mailbox name, enough for its owner to recognize and nobody else to learn. */
function maskEmail(email: string): string {
  const [local, domain] = email.split("@");

  return `${local.slice(0, 1)}•••@${domain}`;
}

/** Turns a stored row into the invite it describes, so nothing past this point handles the nullable columns. */
function toInvite(row: InviteRow): Invite {
  if (row.kind === "link" && row.token) {
    return {
      kind: "link",
      id: row.id,
      organizationId: row.organizationId,
      token: row.token,
      createdBy: row.createdBy,
      createdAt: row.createdAt.toISOString(),
    };
  }

  if (row.kind === "email" && row.email && row.expiresAt) {
    return {
      kind: "email",
      id: row.id,
      organizationId: row.organizationId,
      email: row.email,
      name: row.name,
      sentAt: row.sentAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
    };
  }

  throw new Error(`Invite ${row.id} does not match its kind`);
}

/** Reads a row that a query has already limited to email invites. */
function toEmailInvite(row: InviteRow): EmailInvite {
  const invite = toInvite(row);

  if (invite.kind !== "email") {
    throw new Error(`Invite ${row.id} is not an email invite`);
  }

  return invite;
}

/** Reads a row that a query has already limited to share links. */
function toLinkInvite(row: InviteRow): LinkInvite {
  const invite = toInvite(row);

  if (invite.kind !== "link") {
    throw new Error(`Invite ${row.id} is not a share link`);
  }

  return invite;
}

/** Builds the URL an invite email points at. */
function getInviteLink(appUrl: string, token: string): string {
  return `${appUrl}/invite/${token}`;
}

/** Finds the invite a secret belongs to and says whether it can still be used; reading it changes nothing. */
async function resolveInvite(
  database: Database,
  token: unknown,
): Promise<ResolvedInvite> {
  if (typeof token !== "string" || !token) {
    return { status: "not_found" };
  }

  const [found] = await database
    .select({
      row: invites,
      organizationName: organization.name,
      inviterName: user.name,
    })
    .from(invites)
    .innerJoin(organization, eq(invites.organizationId, organization.id))
    .innerJoin(user, eq(invites.createdBy, user.id))
    .where(eq(invites.tokenHash, hashToken(token)));

  if (!found) {
    return { status: "not_found" };
  }

  if (found.row.acceptedAt) {
    return { status: "accepted" };
  }

  if (found.row.expiresAt && found.row.expiresAt.getTime() <= Date.now()) {
    return { status: "expired" };
  }

  return {
    status: "ready",
    invite: toInvite(found.row),
    organizationName: found.organizationName,
    inviterName: found.inviterName,
  };
}

/** Finds the live share link a secret belongs to, throwing `not_found` for anything else, an email invite's secret included. */
async function resolveShareLink(database: Database, token: unknown) {
  const resolved = await resolveInvite(database, token);

  if (resolved.status !== "ready" || resolved.invite.kind !== "link") {
    throw new ServiceError("not_found", "This link is no longer active");
  }

  return { ...resolved, invite: resolved.invite };
}

/** Loads the two names an invite email is written with: the inviting member's and the organization's. */
async function loadSender(
  database: Database,
  actor: Actor,
  organizationId: string,
) {
  const [sender] = await database
    .select({ inviterName: user.name, organizationName: organization.name })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .innerJoin(organization, eq(member.organizationId, organization.id))
    .where(
      and(
        eq(member.organizationId, organizationId),
        eq(member.userId, actor.userId),
      ),
    );

  return sender;
}

/** Lists the lower-cased addresses of everyone already in the organization. */
async function listMemberEmails(
  database: Database,
  organizationId: string,
): Promise<Set<string>> {
  const rows = await database
    .select({ email: user.email })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.organizationId, organizationId));

  return new Set(rows.map((row) => row.email.toLowerCase()));
}

/** Creates the pending invite for an address, or gives the existing one a new secret and expiry; returns the secret, which is stored nowhere. */
async function createOrRefreshEmailInvite(
  database: Database | Transaction,
  invite: {
    organizationId: string;
    email: string;
    name?: string;
    createdBy: string;
    viaLinkId?: string;
  },
): Promise<string> {
  const token = generateToken();
  const sentAt = new Date();
  const fresh = {
    tokenHash: hashToken(token),
    createdBy: invite.createdBy,
    viaLinkId: invite.viaLinkId ?? null,
    sentAt,
    expiresAt: new Date(sentAt.getTime() + INVITE_TTL_MILLISECONDS),
  };

  await database
    .insert(invites)
    .values({
      ...fresh,
      organizationId: invite.organizationId,
      kind: "email",
      email: invite.email,
      name: invite.name ?? null,
    })
    .onConflictDoUpdate({
      target: [invites.organizationId, invites.email],
      targetWhere: IS_PENDING_EMAIL,
      set: { ...fresh, name: sql`coalesce(excluded.name, ${invites.name})` },
    });

  return token;
}

/** Refuses when an organization would send more than its hourly allowance of invite emails, so an owner account cannot be used to mail in bulk. */
async function requireSendBudget(
  database: Database,
  organizationId: string,
  wanted: number,
): Promise<void> {
  const [recent] = await database
    .select({ total: count() })
    .from(invites)
    .where(
      and(
        eq(invites.organizationId, organizationId),
        eq(invites.kind, "email"),
        gt(invites.sentAt, new Date(Date.now() - MILLISECONDS_PER_HOUR)),
      ),
    );

  if (recent.total + wanted > ORGANIZATION_INVITES_PER_HOUR) {
    throw new ServiceError(
      "conflict",
      `A team can send ${ORGANIZATION_INVITES_PER_HOUR} invites an hour. Try again later.`,
    );
  }
}

/** Adds the user to the organization unless they already belong; safe to run twice at once for the same pair. */
async function ensureMember(
  transaction: Transaction,
  membership: { organizationId: string; userId: string; role: string },
): Promise<{ alreadyMember: boolean }> {
  // The member table has no unique index on (organization, user), so the lock is what stops two inserts.
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`member:${membership.organizationId}:${membership.userId}`}))`,
  );

  const [existing] = await transaction
    .select({ id: member.id })
    .from(member)
    .where(
      and(
        eq(member.organizationId, membership.organizationId),
        eq(member.userId, membership.userId),
      ),
    )
    .limit(1);

  if (existing) {
    return { alreadyMember: true };
  }

  await transaction
    .insert(member)
    .values({ ...membership, createdAt: new Date() });

  return { alreadyMember: false };
}

/**
 * Spends an email invite for a user and makes them a member in one transaction, so the invite is never spent without the membership.
 * Returns the organization id, or undefined when the invite was already spent, expired or cancelled.
 */
async function claimEmailInvite(
  database: Database,
  claim: { inviteId: string; userId: string },
): Promise<string | undefined> {
  return database.transaction(async (transaction) => {
    const now = new Date();
    const [claimed] = await transaction
      .update(invites)
      .set({ acceptedAt: now, acceptedBy: claim.userId })
      .where(
        and(
          eq(invites.id, claim.inviteId),
          eq(invites.kind, "email"),
          isNull(invites.acceptedAt),
          gt(invites.expiresAt, now),
        ),
      )
      .returning({
        organizationId: invites.organizationId,
        role: invites.role,
      });

    if (!claimed) {
      return undefined;
    }

    await ensureMember(transaction, { ...claimed, userId: claim.userId });

    return claimed.organizationId;
  });
}

/**
 * Emails an invite to each address, refreshing the pending invite of anyone invited before; only the organization's owner may.
 * Answers once per distinct address, and an address that already belongs to the organization is reported and not emailed.
 */
async function inviteByEmail(
  database: Database,
  actor: Actor,
  input: { organizationId: string; emails: string[] },
  appUrl: string,
): Promise<InviteByEmailResult[]> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  const emails = [...new Set(input.emails.map(normalizeEmail).filter(Boolean))];

  if (emails.length === 0) {
    throw new ServiceError("invalid", "Enter at least one email address");
  }

  if (emails.length > MAX_EMAILS_PER_REQUEST) {
    throw new ServiceError(
      "invalid",
      `Invite up to ${MAX_EMAILS_PER_REQUEST} people at a time`,
    );
  }

  const sender = await loadSender(database, actor, input.organizationId);

  await requireSendBudget(database, input.organizationId, emails.length);

  const memberEmails = await listMemberEmails(database, input.organizationId);
  const results: InviteByEmailResult[] = [];

  // One at a time keeps the answers in the order typed and stays inside the mail provider's rate limit.
  for (const email of emails) {
    if (!EMAIL_PATTERN.test(email)) {
      results.push({ email, outcome: "invalid" });
    } else if (memberEmails.has(email)) {
      results.push({ email, outcome: "already_member" });
    } else {
      const token = await createOrRefreshEmailInvite(database, {
        organizationId: input.organizationId,
        email,
        createdBy: actor.userId,
      });
      const outcome = await sendEmail(
        buildInviteEmail({
          ...sender,
          to: email,
          link: getInviteLink(appUrl, token),
        }),
      ).then(
        () => "sent" as const,
        (error: unknown) => {
          console.error("[invites] invite email failed", error);

          return "failed" as const;
        },
      );

      results.push({ email, outcome });
    }
  }

  return results;
}

/** Loads a pending email invite for an owner of its organization; a missing invite and a non-member both get `not_found`. */
async function requirePendingInvite(
  database: Database,
  actor: Actor,
  inviteId: string,
) {
  const [row] = isUuid(inviteId)
    ? await database
        .select()
        .from(invites)
        .where(
          and(
            eq(invites.id, inviteId),
            eq(invites.kind, "email"),
            isNull(invites.acceptedAt),
          ),
        )
    : [];

  await requireRowMembership(
    database,
    actor,
    row?.organizationId,
    "Invite not found",
    MANAGER_ROLES,
  );

  return toEmailInvite(row);
}

/** Emails a pending invite again with a new secret and a new 14 days, so the earlier email stops working; only the organization's owner may. */
async function resendInvite(
  database: Database,
  actor: Actor,
  input: { inviteId: string },
  appUrl: string,
): Promise<void> {
  const invite = await requirePendingInvite(database, actor, input.inviteId);
  const sender = await loadSender(database, actor, invite.organizationId);

  await requireSendBudget(database, invite.organizationId, 1);

  const token = await createOrRefreshEmailInvite(database, {
    organizationId: invite.organizationId,
    email: invite.email,
    createdBy: actor.userId,
  });

  await sendEmail(
    buildInviteEmail({
      ...sender,
      to: invite.email,
      link: getInviteLink(appUrl, token),
    }),
  );
}

/** Deletes a pending invite so its emailed link stops working; only the organization's owner may. */
async function cancelInvite(
  database: Database,
  actor: Actor,
  input: { inviteId: string },
): Promise<void> {
  const invite = await requirePendingInvite(database, actor, input.inviteId);

  await database
    .delete(invites)
    .where(and(eq(invites.id, invite.id), isNull(invites.acceptedAt)));
}

/** Returns the organization's share link, or null when it is turned off; only the organization's owner may. */
async function getShareLink(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<LinkInvite | null> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  const [row] = await database
    .select()
    .from(invites)
    .where(
      and(
        eq(invites.organizationId, input.organizationId),
        eq(invites.kind, "link"),
      ),
    );

  return row ? toLinkInvite(row) : null;
}

/** Turns the share link on, or replaces it with a new one so the old link stops working; only the organization's owner may. */
async function createOrResetShareLink(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<LinkInvite> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  const token = generateToken();
  const fresh = {
    token,
    tokenHash: hashToken(token),
    createdBy: actor.userId,
    createdAt: new Date(),
  };

  const [row] = await database
    .insert(invites)
    .values({ ...fresh, organizationId: input.organizationId, kind: "link" })
    .onConflictDoUpdate({
      target: invites.organizationId,
      targetWhere: IS_LINK,
      set: fresh,
    })
    .returning();

  return toLinkInvite(row);
}

/** Turns the share link off; only the organization's owner may. */
async function disableShareLink(
  database: Database,
  actor: Actor,
  input: { organizationId: string },
): Promise<void> {
  await requireMembership(database, actor, input.organizationId, MANAGER_ROLES);

  await database
    .delete(invites)
    .where(
      and(
        eq(invites.organizationId, input.organizationId),
        eq(invites.kind, "link"),
      ),
    );
}

/** Describes an invite to whoever holds its secret, with the invited address masked; needs no sign-in and spends nothing. */
async function lookUpInvite(
  database: Database,
  input: { token: string },
): Promise<InviteLookup> {
  const resolved = await resolveInvite(database, input.token);

  if (resolved.status !== "ready") {
    return resolved;
  }

  const { invite, organizationName, inviterName } = resolved;

  if (invite.kind === "link") {
    return { status: "ready", kind: "link", organizationName, inviterName };
  }

  const [account] = await database
    .select({ id: user.id })
    .from(user)
    .where(eq(sql`lower(${user.email})`, invite.email))
    .limit(1);

  return {
    status: "ready",
    kind: "email",
    organizationName,
    inviterName,
    maskedEmail: maskEmail(invite.email),
    needsName: !account && !invite.name,
  };
}

/**
 * Emails an invite to an address typed on the share-link page; needs no sign-in.
 * It answers the same way for every address, so the page cannot be used to learn who has an account or who is on the team.
 */
async function requestInviteFromLink(
  database: Database,
  input: { token: string; name: string; email: string },
  appUrl: string,
): Promise<void> {
  const {
    invite: link,
    organizationName,
    inviterName,
  } = await resolveShareLink(database, input.token);
  const email = normalizeEmail(input.email);
  const name = typeof input.name === "string" ? input.name.trim() : "";

  if (!EMAIL_PATTERN.test(email)) {
    throw new ServiceError("invalid", "Enter a valid email address");
  }

  if (!name || name.length > MAX_NAME_LENGTH) {
    throw new ServiceError("invalid", "Enter your name");
  }

  // The lock makes the two limits and the write one step, so parallel requests cannot all pass the checks.
  const token = await database.transaction(async (transaction) => {
    await transaction.execute(
      sql`select pg_advisory_xact_lock(hashtext(${`invite-link:${link.id}`}))`,
    );

    const now = Date.now();
    const [recent] = await transaction
      .select({ total: count() })
      .from(invites)
      .where(
        and(
          eq(invites.viaLinkId, link.id),
          gt(invites.sentAt, new Date(now - MILLISECONDS_PER_HOUR)),
        ),
      );

    if (recent.total >= LINK_REQUESTS_PER_HOUR) {
      throw new ServiceError(
        "conflict",
        "This link has sent too many invites in the past hour. Try again later.",
      );
    }

    const [justSent] = await transaction
      .select({ id: invites.id })
      .from(invites)
      .where(
        and(
          eq(invites.organizationId, link.organizationId),
          eq(invites.email, email),
          isNull(invites.acceptedAt),
          gt(invites.sentAt, new Date(now - LINK_RESEND_COOLDOWN_MILLISECONDS)),
        ),
      )
      .limit(1);

    // Without this, one address would count once toward the hourly limit however many emails it was sent.
    if (justSent) {
      return undefined;
    }

    return createOrRefreshEmailInvite(transaction, {
      organizationId: link.organizationId,
      email,
      name,
      createdBy: link.createdBy,
      viaLinkId: link.id,
    });
  });

  if (!token) {
    return;
  }

  await sendEmail(
    buildInviteEmail({
      to: email,
      inviterName,
      organizationName,
      link: getInviteLink(appUrl, token),
    }),
  );
}

/** Adds the signed-in user to the share link's organization as a member; joining twice changes nothing and reports `alreadyMember`. */
async function joinWithLink(
  database: Database,
  actor: Actor,
  input: { token: string },
): Promise<LinkJoin> {
  requireActor(actor);

  const { invite: link, organizationName } = await resolveShareLink(
    database,
    input.token,
  );
  const { alreadyMember } = await database.transaction((transaction) =>
    ensureMember(transaction, {
      organizationId: link.organizationId,
      userId: actor.userId,
      role: "member",
    }),
  );

  return {
    organizationId: link.organizationId,
    organizationName,
    alreadyMember,
  };
}

export {
  cancelInvite,
  claimEmailInvite,
  createOrResetShareLink,
  disableShareLink,
  getShareLink,
  inviteByEmail,
  joinWithLink,
  lookUpInvite,
  requestInviteFromLink,
  resendInvite,
  resolveInvite,
  toEmailInvite,
};
export type {
  EmailInvite,
  InviteByEmailResult,
  InviteLookup,
  LinkInvite,
  LinkJoin,
};
