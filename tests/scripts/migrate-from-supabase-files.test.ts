// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { copyFiles, createSupabaseObjectFetcher } from "../../scripts/migrate-from-supabase/files";
import type { FetchedObject, FileToCopy } from "../../scripts/migrate-from-supabase/files";

const SERVICE_ROLE_KEY = "service-role-key-value";

function found(text: string): FetchedObject {
  return { status: "found", body: new TextEncoder().encode(text) };
}

function pdf(path: string): FileToCopy {
  return { path, contentType: "application/pdf" };
}

function createStorage() {
  return { put: vi.fn(async () => {}) };
}

function copy(overrides: Partial<Parameters<typeof copyFiles>[0]>) {
  return copyFiles({
    files: [],
    storage: createStorage(),
    fetchObject: async () => found("body"),
    concurrency: 2,
    retryDelayMs: 0,
    log: () => {},
    ...overrides,
  });
}

function respond(status: number, body: unknown = "") {
  const text = typeof body === "string" ? body : JSON.stringify(body);

  return vi.fn(async () => new Response(text, { status }));
}

describe("copyFiles", () => {
  it("should put every object under its source path with the row's content type", async () => {
    const storage = createStorage();
    const report = await copy({
      files: [pdf("org/a.pdf"), { path: "org/b.png", contentType: "image/png" }],
      storage,
      fetchObject: async (path) => found(path),
    });

    expect(report).toEqual({
      ran: true,
      total: 2,
      copied: 2,
      alreadyPresent: 0,
      missing: [],
      failed: [],
    });
    expect(storage.put).toHaveBeenCalledWith(
      "org/a.pdf",
      new TextEncoder().encode("org/a.pdf"),
      "application/pdf",
    );
    expect(storage.put).toHaveBeenCalledWith(
      "org/b.png",
      new TextEncoder().encode("org/b.png"),
      "image/png",
    );
  });

  it("should copy a repeated path once", async () => {
    const storage = createStorage();
    const report = await copy({ files: [pdf("org/a.pdf"), pdf("org/a.pdf")], storage });

    expect(report.total).toBe(1);
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it("should record a missing source object without retrying or failing", async () => {
    const storage = createStorage();
    const fetchObject = vi.fn(async (): Promise<FetchedObject> => ({ status: "missing" }));
    const report = await copy({ files: [pdf("org/gone.pdf")], storage, fetchObject });

    expect(report).toMatchObject({ copied: 0, missing: ["org/gone.pdf"], failed: [] });
    expect(fetchObject).toHaveBeenCalledTimes(1);
    expect(storage.put).not.toHaveBeenCalled();
  });

  it("should retry a failed download and succeed on the third try", async () => {
    const fetchObject = vi
      .fn<(path: string) => Promise<FetchedObject>>()
      .mockRejectedValueOnce(new Error("reset"))
      .mockRejectedValueOnce(new Error("reset"))
      .mockResolvedValue(found("body"));
    const report = await copy({ files: [pdf("org/a.pdf")], fetchObject });

    expect(report).toMatchObject({ copied: 1, failed: [] });
    expect(fetchObject).toHaveBeenCalledTimes(3);
  });

  it("should retry a failed upload", async () => {
    const storage = {
      put: vi.fn().mockRejectedValueOnce(new Error("slow down")).mockResolvedValue(undefined),
    };
    const report = await copy({ files: [pdf("org/a.pdf")], storage });

    expect(report.copied).toBe(1);
    expect(storage.put).toHaveBeenCalledTimes(2);
  });

  it("should give up after three tries, record the path and keep copying the others", async () => {
    const fetchObject = vi.fn(async (path: string) => {
      if (path === "org/bad.pdf") {
        throw new Error("boom");
      }

      return found("body");
    });
    const report = await copy({ files: [pdf("org/bad.pdf"), pdf("org/good.pdf")], fetchObject });

    expect(report).toMatchObject({
      copied: 1,
      failed: [{ path: "org/bad.pdf", error: "boom" }],
    });
    expect(fetchObject.mock.calls.filter(([path]) => path === "org/bad.pdf")).toHaveLength(3);
  });

  it("should wait longer before each retry", async () => {
    vi.useFakeTimers();

    const fetchObject = vi.fn(async (): Promise<FetchedObject> => {
      throw new Error("down");
    });
    const pending = copy({ files: [pdf("org/a.pdf")], fetchObject, retryDelayMs: 100 });

    await vi.advanceTimersByTimeAsync(99);
    expect(fetchObject).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchObject).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(199);
    expect(fetchObject).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1);
    expect(fetchObject).toHaveBeenCalledTimes(3);
    expect((await pending).failed).toHaveLength(1);

    vi.useRealTimers();
  });

  it("should skip objects the destination already has when the storage can check", async () => {
    const storage = {
      put: vi.fn(async () => {}),
      exists: vi.fn(async (path: string) => path === "org/a.pdf"),
    };
    const fetchObject = vi.fn(async () => found("body"));
    const report = await copy({
      files: [pdf("org/a.pdf"), pdf("org/b.pdf")],
      storage,
      fetchObject,
    });

    expect(report).toMatchObject({ total: 2, copied: 1, alreadyPresent: 1 });
    expect(fetchObject).toHaveBeenCalledTimes(1);
    expect(storage.put).toHaveBeenCalledTimes(1);
  });

  it("should never run more downloads at once than the concurrency allows", async () => {
    let running = 0;
    let peak = 0;
    const fetchObject = async () => {
      running += 1;
      peak = Math.max(peak, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;

      return found("body");
    };
    const files = Array.from({ length: 9 }, (_unused, index) => pdf(`org/${index}.pdf`));
    const report = await copy({ files, fetchObject, concurrency: 3 });

    expect(report.copied).toBe(9);
    expect(peak).toBe(3);
  });
});

describe("createSupabaseObjectFetcher", () => {
  function createFetcher(fetchImpl: ReturnType<typeof respond>) {
    return createSupabaseObjectFetcher({
      supabaseUrl: "https://project.supabase.co/",
      serviceRoleKey: SERVICE_ROLE_KEY,
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });
  }

  it("should request the object from the song-files bucket with the service role key", async () => {
    const fetchImpl = respond(200, "pdf-bytes");
    const result = await createFetcher(fetchImpl)("org id/song/F#/Lead Sheet.pdf");
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];

    expect(url).toBe(
      "https://project.supabase.co/storage/v1/object/song-files/org%20id/song/F%23/Lead%20Sheet.pdf",
    );
    expect(init.headers).toEqual({ Authorization: `Bearer ${SERVICE_ROLE_KEY}` });
    expect(result).toEqual(found("pdf-bytes"));
  });

  it("should report a 404 as missing", async () => {
    await expect(
      createFetcher(respond(404, { message: "Object not found" }))("a.pdf"),
    ).resolves.toEqual({
      status: "missing",
    });
  });

  it("should report the older 400 response carrying statusCode 404 as missing", async () => {
    const fetchImpl = respond(400, {
      statusCode: "404",
      error: "not_found",
      message: "Object not found",
    });

    await expect(createFetcher(fetchImpl)("a.pdf")).resolves.toEqual({ status: "missing" });
  });

  it("should throw when the bucket itself is missing, so every file is not written off as missing", async () => {
    const fetchImpl = respond(404, { statusCode: "404", message: "Bucket not found" });

    await expect(createFetcher(fetchImpl)("a.pdf")).rejects.toThrow(
      'bucket "song-files" was not found',
    );
  });

  it("should throw on other statuses without echoing the key", async () => {
    const outcomes = await Promise.allSettled([
      createFetcher(respond(500, "oops"))("a.pdf"),
      createFetcher(respond(401, { message: "Invalid JWT" }))("a.pdf"),
      createFetcher(respond(400, { message: "Bad request" }))("a.pdf"),
    ]);
    const messages = outcomes.map((outcome) =>
      outcome.status === "rejected" ? String((outcome.reason as Error).message) : "resolved",
    );

    expect(messages).toEqual([
      "Supabase Storage answered HTTP 500",
      "Supabase Storage answered HTTP 401",
      "Supabase Storage answered HTTP 400",
    ]);
    expect(messages.join(" ")).not.toContain(SERVICE_ROLE_KEY);
  });
});
