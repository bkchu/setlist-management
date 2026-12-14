import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getDb } from "@/db/client";
import {
  createJoinCode,
  listJoinCodes,
  redeemJoinCode,
  revokeJoinCode,
  validateJoinCode,
} from "@/server/services/join-codes";
import { idSchema, parseInput } from "./input";
import { authMiddleware, errorMiddleware } from "./middleware";

const codeInput = parseInput(z.object({ code: z.string() }));

/** Lists an organization's invite codes for one of its members. */
const listJoinCodesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema })))
  .handler(({ context, data }) => listJoinCodes(context.database, context.actor, data));

/** Creates a single-use invite code; the service allows only the organization's owner. */
const createJoinCodeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(z.object({ organizationId: idSchema, expiresInHours: z.number().optional() })),
  )
  .handler(({ context, data }) => createJoinCode(context.database, context.actor, data));

/** Deletes an invite code; the service allows only the organization's owner. */
const revokeJoinCodeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ joinCodeId: idSchema })))
  .handler(({ context, data }) => revokeJoinCode(context.database, context.actor, data));

/** Reports whether an invite code can be redeemed and which organization it opens; needs no session so the join page can greet signed-out visitors. */
const validateJoinCodeFn = createServerFn({ method: "GET" })
  .middleware([errorMiddleware])
  .validator(codeInput)
  .handler(async ({ data }) => validateJoinCode(await getDb(), data));

/** Adds the signed-in user to the code's organization. */
const redeemJoinCodeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(codeInput)
  .handler(({ context, data }) =>
    redeemJoinCode(context.database, context.auth, context.actor, data),
  );

export { createJoinCodeFn, listJoinCodesFn, redeemJoinCodeFn, revokeJoinCodeFn, validateJoinCodeFn };
