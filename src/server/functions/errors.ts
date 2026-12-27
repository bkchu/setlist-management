import { isAPIError } from "better-auth/api";
import { ServerFnError } from "@/lib/server-fn-error";
import type { ServerFnErrorCode } from "@/lib/server-fn-error";
import { ServiceError } from "@/server/services/errors";

const GENERIC_MESSAGE = "Something went wrong";

const STATUS_BY_CODE: Record<ServerFnErrorCode, number> = {
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  conflict: 409,
  busy: 503,
  internal: 500,
};

const CODE_BY_AUTH_STATUS: Record<number, ServerFnErrorCode> = {
  401: "unauthorized",
  403: "forbidden",
  404: "not_found",
  409: "conflict",
};

/**
 * Turns anything a handler threw into the error the browser may see.
 * Service and Better Auth errors keep their message; everything else is logged here and replaced by a generic one.
 */
function toServerFnError(error: unknown): ServerFnError {
  if (error instanceof ServerFnError) {
    return error;
  }

  if (error instanceof ServiceError) {
    return new ServerFnError(error.code, error.message);
  }

  if (isAPIError(error) && error.statusCode >= 400 && error.statusCode < 500) {
    return new ServerFnError(
      CODE_BY_AUTH_STATUS[error.statusCode] ?? "invalid",
      error.body?.message || error.message || GENERIC_MESSAGE,
    );
  }

  console.error("[server function] unexpected error", error);

  return new ServerFnError("internal", GENERIC_MESSAGE);
}

/** Maps an error code to the HTTP status its response carries. */
function getErrorStatus(error: ServerFnError): number {
  return STATUS_BY_CODE[error.code];
}

export { GENERIC_MESSAGE, getErrorStatus, toServerFnError };
