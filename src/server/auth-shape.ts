import { organization } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";

const authAdvanced = {
  database: { generateId: "uuid" },
} as const;

function createAuthPlugins() {
  // tanstackStartCookies has to be the last plugin or sign-in responses lose their Set-Cookie header.
  return [
    organization({
      allowUserToCreateOrganization: true,
      creatorRole: "owner",
      membershipLimit: 500,
    }),
    tanstackStartCookies(),
  ];
}

export { authAdvanced, createAuthPlugins };
