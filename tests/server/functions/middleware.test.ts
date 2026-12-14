// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerFnError } from "@/lib/server-fn-error";
import { onUnauthorized } from "@/lib/unauthorized";
import { authMiddleware, errorMiddleware } from "@/server/functions/middleware";
import { ServiceError } from "@/server/services/errors";

const mocks = vi.hoisted(() => ({
  getSession: vi.fn(),
  getRequestHeaders: vi.fn(),
  setResponseStatus: vi.fn(),
  database: { name: "test-database" },
}));

vi.mock("@tanstack/react-start/server", () => ({
  getRequestHeaders: mocks.getRequestHeaders,
  setResponseStatus: mocks.setResponseStatus,
}));

vi.mock("@/server/auth", () => ({
  getAuth: async () => ({ api: { getSession: mocks.getSession } }),
}));

vi.mock("@/db/client", () => ({
  getDb: async () => mocks.database,
}));

type MiddlewareStep = (options: { next: (...args: unknown[]) => unknown }) => Promise<unknown>;

const runAuthServer = authMiddleware.options.server as unknown as MiddlewareStep;
const runAuthClient = authMiddleware.options.client as unknown as MiddlewareStep;
const runErrorServer = errorMiddleware.options.server as unknown as MiddlewareStep;

describe("authMiddleware", () => {
  const requestHeaders = new Headers({ cookie: "session=abc" });

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getRequestHeaders.mockReturnValue(requestHeaders);
  });

  it("should reject a call without a session as unauthorized and never reach the handler", async () => {
    const next = vi.fn();

    mocks.getSession.mockResolvedValue(null);

    await expect(runAuthServer({ next })).rejects.toMatchObject({
      name: "ServiceError",
      code: "unauthorized",
      message: "You must be signed in",
    });
    expect(next).not.toHaveBeenCalled();
  });

  it("should pass the session's user to the handler as the actor", async () => {
    const next = vi.fn().mockResolvedValue("handler result");

    mocks.getSession.mockResolvedValue({ user: { id: "user-1" }, session: { id: "session-1" } });

    await expect(runAuthServer({ next })).resolves.toBe("handler result");
    expect(mocks.getSession).toHaveBeenCalledWith({ headers: requestHeaders });
    expect(next).toHaveBeenCalledTimes(1);
    expect(next.mock.calls[0][0]).toMatchObject({
      context: { actor: { userId: "user-1" }, database: mocks.database },
    });
  });

  it("should run behind the error middleware so a missing session leaves as a 401", async () => {
    mocks.getSession.mockResolvedValue(null);

    expect(authMiddleware.options.middleware).toContain(errorMiddleware);
    await expect(
      runErrorServer({ next: () => runAuthServer({ next: vi.fn() }) }),
    ).rejects.toMatchObject({
      name: "ServerFnError",
      code: "unauthorized",
    });
    expect(mocks.setResponseStatus).toHaveBeenCalledWith(401);
  });

  it("should tell the browser's listeners when a call comes back unauthorized", async () => {
    const listener = vi.fn();
    const unsubscribe = onUnauthorized(listener);
    const unauthorized = new ServerFnError("unauthorized", "You must be signed in");
    const forbidden = new ServerFnError("forbidden", "Only an owner can do that");

    await expect(runAuthClient({ next: () => Promise.reject(forbidden) })).rejects.toBe(forbidden);
    expect(listener).not.toHaveBeenCalled();

    await expect(runAuthClient({ next: () => Promise.reject(unauthorized) })).rejects.toBe(
      unauthorized,
    );
    expect(listener).toHaveBeenCalledTimes(1);

    unsubscribe();
    await expect(runAuthClient({ next: () => Promise.reject(unauthorized) })).rejects.toBe(
      unauthorized,
    );
    expect(listener).toHaveBeenCalledTimes(1);
  });
});

describe("errorMiddleware", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("should return the handler result untouched when nothing throws", async () => {
    await expect(runErrorServer({ next: async () => ({ ok: true }) })).resolves.toEqual({
      ok: true,
    });
    expect(mocks.setResponseStatus).not.toHaveBeenCalled();
  });

  it("should send a service error with its code, message and status", async () => {
    const failure = new ServiceError("forbidden", "You are not a member of this organization");

    await expect(runErrorServer({ next: () => Promise.reject(failure) })).rejects.toMatchObject({
      name: "ServerFnError",
      code: "forbidden",
      message: "You are not a member of this organization",
    });
    expect(mocks.setResponseStatus).toHaveBeenCalledWith(403);
  });

  it("should send an unexpected error as a generic 500 and log the original", async () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("Failed query: select * from users\nparams: s3cret");

    await expect(runErrorServer({ next: () => Promise.reject(failure) })).rejects.toMatchObject({
      name: "ServerFnError",
      code: "internal",
      message: "Something went wrong",
    });
    expect(mocks.setResponseStatus).toHaveBeenCalledWith(500);
    expect(logSpy).toHaveBeenCalledWith("[server function] unexpected error", failure);

    logSpy.mockRestore();
  });
});
