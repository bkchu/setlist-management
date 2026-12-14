// @vitest-environment node
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { MAX_UPLOAD_BYTES, handleLocalFileRequest } from "@/server/local-files";
import { getStorage, setStorageForTests } from "@/server/storage";

const ORIGIN = "http://localhost:3000";
const FILE_PATH = "organizations/org-1/chart.pdf";
const PDF_BYTES = new TextEncoder().encode("%PDF-1.4 chart");

describe("handleLocalFileRequest", () => {
  let storageDir: string;

  async function signedUrl(method: "GET" | "PUT", path = FILE_PATH): Promise<URL> {
    const storage = getStorage();
    const relativeUrl =
      method === "GET"
        ? await storage.getDownloadUrl(path, 600)
        : await storage.getUploadUrl(path, "application/pdf");

    return new URL(relativeUrl, ORIGIN);
  }

  function request(method: string, url: URL, body?: Uint8Array): Promise<Response> {
    const path = decodeURIComponent(url.pathname.replace("/api/files/", ""));

    return handleLocalFileRequest(
      new Request(url, { method, body: body ? new Uint8Array(body) : undefined }),
      path,
    );
  }

  beforeAll(async () => {
    storageDir = await mkdtemp(join(tmpdir(), "local-files-test-"));
    vi.stubEnv("LOCAL_STORAGE_DIR", storageDir);
    vi.stubEnv("R2_BUCKET", "");
    setStorageForTests(undefined);
    await getStorage().put(FILE_PATH, PDF_BYTES, "application/pdf");
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.stubEnv("NODE_ENV", "test");
    vi.stubEnv("R2_BUCKET", "");
  });

  afterAll(async () => {
    vi.unstubAllEnvs();
    setStorageForTests(undefined);
    await rm(storageDir, { recursive: true, force: true });
  });

  it("should serve a file for a valid signed GET with a private cache header and a type from its extension", async () => {
    const response = await request("GET", await signedUrl("GET"));

    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Type")).toBe("application/pdf");
    expect(response.headers.get("Cache-Control")).toBe("private");
    expect(response.headers.get("X-Content-Type-Options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PDF_BYTES);
  });

  it("should store the body of a valid signed PUT", async () => {
    const uploadPath = "organizations/org-1/uploaded.png";
    const body = new Uint8Array([1, 2, 3, 4]);
    const response = await request("PUT", await signedUrl("PUT", uploadPath), body);

    expect(response.status).toBe(200);
    expect(new Uint8Array(await readFile(join(storageDir, uploadPath)))).toEqual(body);
  });

  it("should reject a bad signature", async () => {
    const url = await signedUrl("GET");

    url.searchParams.set("signature", "0".repeat(64));

    expect((await request("GET", url)).status).toBe(403);
  });

  it("should reject a URL with no signature at all", async () => {
    expect((await request("GET", new URL(`/api/files/${FILE_PATH}`, ORIGIN))).status).toBe(403);
  });

  it("should reject a signature made for another file", async () => {
    const url = await signedUrl("GET", "organizations/org-2/other.pdf");
    const response = await handleLocalFileRequest(new Request(url), FILE_PATH);

    expect(response.status).toBe(403);
  });

  it("should reject an expired URL", async () => {
    const url = await signedUrl("GET");

    vi.useFakeTimers();
    vi.setSystemTime(Date.now() + 601_000);

    expect((await request("GET", url)).status).toBe(403);
  });

  it("should reject a download signature used to upload", async () => {
    const response = await request("PUT", await signedUrl("GET"), new Uint8Array([9]));

    expect(response.status).toBe(403);
    expect(new Uint8Array(await readFile(join(storageDir, FILE_PATH)))).toEqual(PDF_BYTES);
  });

  it("should answer 404 to any method other than GET and PUT", async () => {
    const url = await signedUrl("GET");

    expect((await request("DELETE", url)).status).toBe(404);
    expect((await request("POST", url)).status).toBe(404);
  });

  it("should answer 404 to a path that climbs out of the storage folder", async () => {
    const url = await signedUrl("GET");
    const attempts = [
      "../outside.txt",
      "organizations/../../etc/passwd",
      "organizations//chart.pdf",
      "organizations\\..\\secret",
      "",
    ];
    const statuses = await Promise.all(
      attempts.map(async (path) => (await handleLocalFileRequest(new Request(url), path)).status),
    );

    expect(statuses).toEqual([404, 404, 404, 404, 404]);
  });

  it("should answer 404 for a signed URL whose file does not exist", async () => {
    expect(
      (await request("GET", await signedUrl("GET", "organizations/org-1/missing.pdf"))).status,
    ).toBe(404);
  });

  it("should refuse an upload larger than 25 MB", async () => {
    const uploadPath = "organizations/org-1/huge.pdf";
    const url = await signedUrl("PUT", uploadPath);
    const declared = await handleLocalFileRequest(
      new Request(url, {
        method: "PUT",
        body: new Uint8Array(8),
        headers: { "Content-Length": String(MAX_UPLOAD_BYTES + 1) },
      }),
      uploadPath,
    );
    const streamed = await request("PUT", url, new Uint8Array(MAX_UPLOAD_BYTES + 1));

    expect(declared.status).toBe(413);
    expect(streamed.status).toBe(413);
    await expect(readFile(join(storageDir, uploadPath))).rejects.toThrow();
  });

  it("should answer 404 in production", async () => {
    const url = await signedUrl("GET");

    vi.stubEnv("NODE_ENV", "production");

    expect((await request("GET", url)).status).toBe(404);
  });

  it("should answer 404 once object storage is configured", async () => {
    const url = await signedUrl("GET");

    vi.stubEnv("R2_BUCKET", "charts");
    vi.stubEnv("R2_ACCESS_KEY_ID", "key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "secret");
    vi.stubEnv("R2_ACCOUNT_ID", "account");

    expect((await request("GET", url)).status).toBe(404);
  });
});
