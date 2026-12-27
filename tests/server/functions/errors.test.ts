// @vitest-environment node
import { APIError } from "better-auth/api";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerFnError, isUnauthorizedError, serverFnErrorAdapter } from "@/lib/server-fn-error";
import { GENERIC_MESSAGE, getErrorStatus, toServerFnError } from "@/server/functions/errors";
import { idSchema, parseInput } from "@/server/functions/input";
import { ServiceError } from "@/server/services/errors";
import { z } from "zod";

describe("toServerFnError", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("should keep the code and message of a service error", () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const mapped = toServerFnError(
      new ServiceError("forbidden", "You are not a member of this organization"),
    );

    expect(mapped).toBeInstanceOf(ServerFnError);
    expect(mapped.code).toBe("forbidden");
    expect(mapped.message).toBe("You are not a member of this organization");
    expect(logSpy).not.toHaveBeenCalled();
  });

  it("should pass an existing server function error through untouched", () => {
    const original = new ServerFnError("invalid", "Invalid songId: Required");

    expect(toServerFnError(original)).toBe(original);
  });

  it("should replace an unexpected error with a generic message and log the original", () => {
    const logSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error(
      "Failed query: select secret from users where token = $1\nparams: s3cret",
    );
    const mapped = toServerFnError(failure);

    expect(mapped.code).toBe("internal");
    expect(mapped.message).toBe(GENERIC_MESSAGE);
    expect(mapped.message).not.toContain("s3cret");
    expect(logSpy).toHaveBeenCalledWith("[server function] unexpected error", failure);
  });

  it("should hide a thrown value that is not an error", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(toServerFnError("boom")).toMatchObject({ code: "internal", message: GENERIC_MESSAGE });
  });

  it("should map an auth client error by its status and keep its message", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(
      toServerFnError(
        new APIError("FORBIDDEN", { message: "You are not allowed to create a new organization" }),
      ),
    ).toMatchObject({
      code: "forbidden",
      message: "You are not allowed to create a new organization",
    });
    expect(
      toServerFnError(new APIError("BAD_REQUEST", { message: "Slug is taken" })),
    ).toMatchObject({
      code: "invalid",
      message: "Slug is taken",
    });
  });

  it("should hide an auth server error", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    expect(
      toServerFnError(
        new APIError("INTERNAL_SERVER_ERROR", { message: "database is down at 10.0.0.4" }),
      ),
    ).toMatchObject({ code: "internal", message: GENERIC_MESSAGE });
  });
});

describe("getErrorStatus", () => {
  it("should give each code its own HTTP status", () => {
    const statuses = (
      ["unauthorized", "forbidden", "not_found", "invalid", "conflict", "busy", "internal"] as const
    ).map((code) => getErrorStatus(new ServerFnError(code, "message")));

    expect(statuses).toEqual([401, 403, 404, 400, 409, 503, 500]);
  });
});

describe("serverFnErrorAdapter", () => {
  it("should carry the code and message across serialization", () => {
    const original = new ServerFnError("not_found", "Song not found");
    const serialized = serverFnErrorAdapter.toSerializable(original);
    const revived = serverFnErrorAdapter.fromSerializable(JSON.parse(JSON.stringify(serialized)));

    expect(serverFnErrorAdapter.test(original)).toBe(true);
    expect(serverFnErrorAdapter.test(new Error("plain"))).toBe(false);
    expect(revived).toBeInstanceOf(ServerFnError);
    expect(revived).toMatchObject({ code: "not_found", message: "Song not found" });
  });

  it("should recognize only the unauthorized code as a lost session", () => {
    expect(isUnauthorizedError(new ServerFnError("unauthorized", "You must be signed in"))).toBe(
      true,
    );
    expect(isUnauthorizedError(new ServerFnError("forbidden", "Only an owner can do that"))).toBe(
      false,
    );
    expect(isUnauthorizedError(new Error("You must be signed in"))).toBe(false);
  });
});

describe("parseInput", () => {
  const validate = parseInput(z.object({ songId: idSchema, title: z.string().optional() }));

  it("should return the parsed input when it matches the schema", () => {
    expect(validate({ songId: "song-1", title: "Cornerstone" })).toEqual({
      songId: "song-1",
      title: "Cornerstone",
    });
  });

  it("should reject bad input as an invalid error naming the field", () => {
    let thrown: unknown;

    try {
      validate({ songId: "" });
    } catch (error) {
      thrown = error;
    }

    expect(thrown).toBeInstanceOf(ServerFnError);
    expect(thrown).toMatchObject({ code: "invalid" });
    expect((thrown as ServerFnError).message).toMatch(/^Invalid songId: /);
  });
});
