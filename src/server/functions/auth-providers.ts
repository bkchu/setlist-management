import { createServerFn } from "@tanstack/react-start";
import { getAuth } from "@/server/auth";
import { errorMiddleware } from "./middleware";

/** Tells the sign-in page which social providers have credentials configured; needs no session. */
const getAuthProvidersFn = createServerFn({ method: "GET" })
  .middleware([errorMiddleware])
  .handler(async () => {
    const { socialProviders } = (await getAuth()).options;

    return {
      google: Boolean(socialProviders?.google),
      github: Boolean(socialProviders?.github),
    };
  });

export { getAuthProvidersFn };
