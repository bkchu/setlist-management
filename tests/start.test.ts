// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { serverFnErrorAdapter } from "@/lib/server-fn-error";
import { startInstance } from "@/start";

type RequestStep = (options: {
  request: Request;
  handlerType: "serverFn" | "router";
  next: () => unknown;
}) => Promise<unknown>;

const SERVER_FN_URL = "https://app.example.test/_serverFn/abc";

async function runRequestMiddleware(
  handlerType: "serverFn" | "router",
  headers: Record<string, string>,
) {
  const { requestMiddleware = [] } = await startInstance.getOptions();
  const [csrfMiddleware] = requestMiddleware;
  const next = vi.fn(() => "passed");
  const run = csrfMiddleware?.options.server as unknown as RequestStep;
  const result = await run({
    request: new Request(SERVER_FN_URL, { method: "POST", headers }),
    handlerType,
    next,
  });

  return { result, next };
}

describe("start instance", () => {
  it("should keep pages client-rendered and register the error adapter", async () => {
    const options = await startInstance.getOptions();

    expect(options.defaultSsr).toBe(false);
    expect(options.requestMiddleware).toHaveLength(1);
    expect(options.serializationAdapters).toContain(serverFnErrorAdapter);
  });

  it("should let a same-origin server function call through", async () => {
    const byFetchSite = await runRequestMiddleware("serverFn", { "Sec-Fetch-Site": "same-origin" });
    const byOrigin = await runRequestMiddleware("serverFn", { Origin: "https://app.example.test" });

    expect(byFetchSite.result).toBe("passed");
    expect(byOrigin.result).toBe("passed");
  });

  it("should answer 403 to a cross-site server function call without running it", async () => {
    const attempts: Record<string, string>[] = [
      { "Sec-Fetch-Site": "cross-site", Origin: "https://evil.example" },
      { "Sec-Fetch-Site": "same-site" },
      { Origin: "https://evil.example" },
      { Referer: "https://evil.example/page" },
    ];

    for (const headers of attempts) {
      const { result, next } = await runRequestMiddleware("serverFn", headers);

      expect(result).toBeInstanceOf(Response);
      expect((result as Response).status).toBe(403);
      expect(next).not.toHaveBeenCalled();
    }
  });

  it("should answer 403 to a server function call that carries no origin information", async () => {
    const { result, next } = await runRequestMiddleware("serverFn", {});

    expect((result as Response).status).toBe(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("should leave page and API route requests alone", async () => {
    const { result, next } = await runRequestMiddleware("router", {
      Origin: "https://evil.example",
    });

    expect(result).toBe("passed");
    expect(next).toHaveBeenCalledTimes(1);
  });
});
