import { createMiddleware } from "@tanstack/react-start";
import { getRequestHeaders, setResponseStatus } from "@tanstack/react-start/server";
import { getDb } from "@/db/client";
import { isUnauthorizedError } from "@/lib/server-fn-error";
import { reportUnauthorized } from "@/lib/unauthorized";
import { getAuth } from "@/server/auth";
import { ServiceError } from "@/server/services/errors";
import { getErrorStatus, toServerFnError } from "./errors";

/** Makes every error leaving a server function a `ServerFnError`, so nothing internal reaches the browser. */
const errorMiddleware = createMiddleware({ type: "function" }).server(async ({ next }) => {
  try {
    return await next();
  } catch (error) {
    const mapped = toServerFnError(error);

    setResponseStatus(getErrorStatus(mapped));

    throw mapped;
  }
});

/** Requires a signed-in session and hands the handler its actor, database and auth instance. */
const authMiddleware = createMiddleware({ type: "function" })
  .middleware([errorMiddleware])
  .client(async ({ next }) => {
    try {
      return await next();
    } catch (error) {
      if (isUnauthorizedError(error)) {
        reportUnauthorized();
      }

      throw error;
    }
  })
  .server(async ({ next }) => {
    const auth = await getAuth();
    const session = await auth.api.getSession({ headers: getRequestHeaders() });

    if (!session) {
      throw new ServiceError("unauthorized", "You must be signed in");
    }

    return next({
      context: { actor: { userId: session.user.id }, database: await getDb(), auth },
    });
  });

export { authMiddleware, errorMiddleware };
