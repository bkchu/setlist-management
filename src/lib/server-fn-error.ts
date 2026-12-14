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

/** Tells whether a server function rejected the call because there is no valid session. */
function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ServerFnError && error.code === "unauthorized";
}

export { ServerFnError, isUnauthorizedError, serverFnErrorAdapter };
export type { ServerFnErrorCode };
