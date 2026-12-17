import { createServerFn } from "@tanstack/react-start";
import { getRequestHeaders } from "@tanstack/react-start/server";
import { z } from "zod";
import { getDb } from "@/db/client";
import { getAppUrl } from "@/server/app-url";
import {
  cancelInvite,
  createOrResetShareLink,
  disableShareLink,
  getShareLink,
  inviteByEmail,
  joinWithLink,
  lookUpInvite,
  requestInviteFromLink,
  resendInvite,
} from "@/server/services/invites";
import { idSchema, parseInput } from "./input";
import { authMiddleware, errorMiddleware } from "./middleware";

const organizationInput = parseInput(z.object({ organizationId: idSchema }));
const inviteInput = parseInput(z.object({ inviteId: idSchema }));
const tokenInput = parseInput(z.object({ token: z.string().min(1) }));

/** Emails an invite to each address; the service allows only the organization's owner. */
const inviteByEmailFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema, emails: z.array(z.string()) })))
  .handler(({ context, data }) =>
    inviteByEmail(context.database, context.actor, data, getAppUrl(getRequestHeaders())),
  );

/** Emails a pending invite again; the service allows only the organization's owner. */
const resendInviteFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(inviteInput)
  .handler(({ context, data }) =>
    resendInvite(context.database, context.actor, data, getAppUrl(getRequestHeaders())),
  );

/** Cancels a pending invite; the service allows only the organization's owner. */
const cancelInviteFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(inviteInput)
  .handler(({ context, data }) => cancelInvite(context.database, context.actor, data));

/** Returns the organization's share link or null; the service allows only the organization's owner. */
const getShareLinkFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(organizationInput)
  .handler(({ context, data }) => getShareLink(context.database, context.actor, data));

/** Turns the share link on or replaces it; the service allows only the organization's owner. */
const createOrResetShareLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(organizationInput)
  .handler(({ context, data }) => createOrResetShareLink(context.database, context.actor, data));

/** Turns the share link off; the service allows only the organization's owner. */
const disableShareLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(organizationInput)
  .handler(({ context, data }) => disableShareLink(context.database, context.actor, data));

/** Describes an invite to whoever holds its secret; needs no session, and being a GET it must never spend the invite. */
const lookUpInviteFn = createServerFn({ method: "GET" })
  .middleware([errorMiddleware])
  .validator(tokenInput)
  .handler(async ({ data }) => lookUpInvite(await getDb(), data));

/** Emails an invite to an address typed on the share-link page; needs no session. */
const requestInviteFromLinkFn = createServerFn({ method: "POST" })
  .middleware([errorMiddleware])
  .validator(
    parseInput(z.object({ token: z.string().min(1), name: z.string(), email: z.string() })),
  )
  .handler(async ({ data }) =>
    requestInviteFromLink(await getDb(), data, getAppUrl(getRequestHeaders())),
  );

/** Adds the signed-in user to the share link's organization. */
const joinWithLinkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(tokenInput)
  .handler(({ context, data }) => joinWithLink(context.database, context.actor, data));

export {
  cancelInviteFn,
  createOrResetShareLinkFn,
  disableShareLinkFn,
  getShareLinkFn,
  inviteByEmailFn,
  joinWithLinkFn,
  lookUpInviteFn,
  requestInviteFromLinkFn,
  resendInviteFn,
};
