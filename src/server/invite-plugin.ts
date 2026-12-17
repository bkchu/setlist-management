import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { revokeUnprovenAccountAccess } from "better-auth/db";
import { z } from "zod";
import type { Database } from "@/db/client";
import { claimEmailInvite, resolveInvite } from "@/server/services/invites";
import type { EmailInvite } from "@/server/services/invites";

type AcceptContext = Parameters<typeof revokeUnprovenAccountAccess>[0];
type AcceptedInvite = { organizationId: string; userId: string };

const MAX_NAME_LENGTH = 100;
const ACCEPT_PATH = "/invite/accept";

// Parsed by hand because the endpoint's `body` option wants better-auth's own zod 4, and the app's zod is 3.
const acceptBodySchema = z.object({
  token: z.string().min(1),
  name: z.string().trim().max(MAX_NAME_LENGTH).optional(),
});

const INVITE_ERRORS = {
  not_found: new APIError("NOT_FOUND", {
    code: "INVITE_NOT_FOUND",
    message: "This invite does not exist",
  }),
  expired: new APIError("GONE", { code: "INVITE_EXPIRED", message: "This invite has expired" }),
  accepted: new APIError("CONFLICT", {
    code: "INVITE_ALREADY_ACCEPTED",
    message: "This invite has already been used",
  }),
} as const;

/**
 * Returns the account for the invited address, creating it when there is none.
 * Opening the emailed link proves the mailbox, so a new account starts verified and an unverified one is verified after losing any password or session set before that proof.
 */
async function findOrCreateInvitee(ctx: AcceptContext, invite: EmailInvite, typedName?: string) {
  const { internalAdapter } = ctx.context;
  const existing = (await internalAdapter.findUserByEmail(invite.email))?.user;

  if (existing) {
    return existing.emailVerified ? existing : revokeUnprovenAccountAccess(ctx, existing.id);
  }

  const name = typedName || invite.name;

  if (!name) {
    throw new APIError("BAD_REQUEST", { code: "NAME_REQUIRED", message: "Enter your name" });
  }

  try {
    return await internalAdapter.createUser(
      { email: invite.email, emailVerified: true, name },
      { method: "invite" },
    );
  } catch (error) {
    // A second request for the same invite can create the account first; that account is the one to use.
    const created = (await internalAdapter.findUserByEmail(invite.email))?.user;

    if (!created) {
      throw error;
    }

    return created;
  }
}

/**
 * Adds `POST /invite/accept`, which turns an emailed invite into an account, a membership and a session in one request.
 * There is no GET form on purpose: mail scanners open every link in an email, and opening one must never spend the invite.
 */
function invitePlugin(database: Database) {
  return {
    id: "invite",
    endpoints: {
      acceptInvite: createAuthEndpoint(ACCEPT_PATH, { method: "POST" }, async (ctx) => {
        const body = acceptBodySchema.safeParse(ctx.body);

        if (!body.success) {
          throw INVITE_ERRORS.not_found;
        }

        const resolved = await resolveInvite(database, body.data.token);

        if (resolved.status !== "ready") {
          throw INVITE_ERRORS[resolved.status];
        }

        if (resolved.invite.kind !== "email") {
          throw INVITE_ERRORS.not_found;
        }

        const invitee = await findOrCreateInvitee(ctx, resolved.invite, body.data.name);

        if (!invitee) {
          throw INVITE_ERRORS.not_found;
        }

        const organizationId = await claimEmailInvite(database, {
          inviteId: resolved.invite.id,
          userId: invitee.id,
        });

        if (!organizationId) {
          throw INVITE_ERRORS.accepted;
        }

        const session = await ctx.context.internalAdapter.createSession(invitee.id);

        await setSessionCookie(ctx, { session, user: invitee });

        return ctx.json<AcceptedInvite>({ organizationId, userId: invitee.id });
      }),
    },
    rateLimit: [
      {
        pathMatcher: (path: string) => path.startsWith(ACCEPT_PATH),
        window: 60,
        max: 10,
      },
    ],
  } satisfies BetterAuthPlugin;
}

export { invitePlugin };
export type { AcceptedInvite };
