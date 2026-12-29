import { createSerializationAdapter } from "@tanstack/react-router";
import type { ServiceErrorCode } from "@/server/services/errors";

type ServerFnErrorCode = ServiceErrorCode | "internal";

/** The one error shape a server function sends to the browser: a code to branch on and a message safe to show. */
class ServerFnError extends Error {
  code: ServerFnErrorCode;

  constructor(code: ServerFnErrorCode, message: string) {
    super(message);
    this.name = "ServerFnError";
    this.code = code;
  }
}

// Start sends a thrown Error as its message alone, so the code needs its own adapter to cross the wire.
const serverFnErrorAdapter = createSerializationAdapter({
  key: "ServerFnError",
  test: (value): value is ServerFnError => value instanceof ServerFnError,
  toSerializable: (error) => ({ code: error.code, message: error.message }),
  fromSerializable: (serialized) => new ServerFnError(serialized.code, serialized.message),
});

/** Tells whether an error came from a server function, so its message is safe to show. */
function isServerFnError(error: unknown): error is ServerFnError {
  return error instanceof ServerFnError;
}

/** Tells whether a server function rejected the call because there is no valid session. */
function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ServerFnError && error.code === "unauthorized";
}

/** Tells whether a server function refused the call because the data changed since the caller read it. */
function isConflictError(error: unknown): error is ServerFnError {
  return error instanceof ServerFnError && error.code === "conflict";
}

/** Words a failed save: what the server said when someone else was first, and otherwise what the caller calls it. */
function describeSaveError(error: unknown, fallback: string): string {
  return isConflictError(error) ? error.message : fallback;
}

export {
  describeSaveError,
  ServerFnError,
  isConflictError,
  isServerFnError,
  isUnauthorizedError,
  serverFnErrorAdapter,
};
export type { ServerFnErrorCode };
