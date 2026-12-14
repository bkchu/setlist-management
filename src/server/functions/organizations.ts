import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  canAccessOrganization,
  createOrganization,
  getOrganization,
  listOrganizations,
} from "@/server/services/organizations";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";

const organizationInput = parseInput(z.object({ organizationId: idSchema }));

/** Lists the organizations the signed-in user belongs to. */
const listOrganizationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => listOrganizations(context.database, context.actor));

/** Returns one organization the signed-in user belongs to. */
const getOrganizationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(organizationInput)
  .handler(({ context, data }) => getOrganization(context.database, context.actor, data));

/** Tells whether the signed-in user is a member of the organization. */
const canAccessOrganizationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(organizationInput)
  .handler(({ context, data }) => canAccessOrganization(context.database, context.actor, data));

/** Creates an organization owned by the signed-in user. */
const createOrganizationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ name: z.string() })))
  .handler(({ context, data }) =>
    createOrganization(context.database, context.auth, context.actor, data),
  );

export { canAccessOrganizationFn, createOrganizationFn, getOrganizationFn, listOrganizationsFn };
