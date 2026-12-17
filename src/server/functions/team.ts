import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { listTeam, removeMember } from "@/server/services/team";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";

/** Lists an organization's members, plus its pending invites when the caller is an owner. */
const listTeamFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema })))
  .handler(({ context, data }) => listTeam(context.database, context.actor, data));

/** Removes a member from the organization; the service allows only an owner. */
const removeMemberFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema, userId: idSchema })))
  .handler(({ context, data }) => removeMember(context.database, context.actor, data));

export { listTeamFn, removeMemberFn };
