import type { BetterAuthPlugin } from "better-auth";
import { organization } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";

const authAdvanced = {
  database: { generateId: "uuid" },
} as const;

/**
 * Lists the auth plugins in the order they must run; `signInPlugins` are the ones that start a session and add no tables.
 * The schema generator calls this with none, which keeps it free of the app's database.
 */
function createAuthPlugins<SignInPlugins extends BetterAuthPlugin[]>(
  ...signInPlugins: SignInPlugins
) {
  // tanstackStartCookies has to be the last plugin or sign-in responses lose their Set-Cookie header.
  return [
    organization({
      allowUserToCreateOrganization: true,
      creatorRole: "owner",
      membershipLimit: 500,
    }),
    ...signInPlugins,
    tanstackStartCookies(),
  ];
}

export { authAdvanced, createAuthPlugins };
