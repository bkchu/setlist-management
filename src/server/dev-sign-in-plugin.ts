import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";

const DEV_SIGN_IN_PATH = "/dev/sign-in";

/** Signs the local dev server in as `DEV_SIGN_IN_EMAIL` with no password; it answers 404 outside development or when that variable is unset. */
function devSignInPlugin() {
  return {
    id: "dev-sign-in",
    endpoints: {
      devSignIn: createAuthEndpoint(DEV_SIGN_IN_PATH, { method: "GET" }, async (ctx) => {
        const email = process.env.DEV_SIGN_IN_EMAIL;

        if (process.env.NODE_ENV !== "development" || !email) {
          throw new APIError("NOT_FOUND");
        }

        const found = await ctx.context.internalAdapter.findUserByEmail(email);

        if (!found) {
          throw new APIError("NOT_FOUND", { message: "DEV_SIGN_IN_EMAIL has no account in this database" });
        }

        const session = await ctx.context.internalAdapter.createSession(found.user.id);

        await setSessionCookie(ctx, { session, user: found.user });

        throw ctx.redirect("/");
      }),
    },
  } satisfies BetterAuthPlugin;
}

export { devSignInPlugin };
