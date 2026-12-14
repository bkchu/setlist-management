// @vitest-environment node
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { getStorage, readLocalFile, setStorageForTests, writeLocalFile } from "@/server/storage";

const FILE_PATH = "organizations/org-1/chart.png";
const BYTES = new Uint8Array([1, 2, 3]);

describe("S3 storage driver", () => {
  function buildS3Driver() {
    vi.stubEnv("R2_BUCKET", "charts");
    vi.stubEnv("R2_ACCESS_KEY_ID", "test-access-key");
    vi.stubEnv("R2_SECRET_ACCESS_KEY", "test-secret-key");
    vi.stubEnv("S3_ENDPOINT", "https://example.invalid");
    setStorageForTests(undefined);

    return getStorage();
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    setStorageForTests(undefined);
  });

  it("should presign an upload URL for the bucket and key with no checksum of an empty body", async () => {
    const url = new URL(await buildS3Driver().getUploadUrl(FILE_PATH, "image/png"));
    const parameterNames = [...url.searchParams.keys()].map((name) => name.toLowerCase());
    const signedHeaders = (url.searchParams.get("X-Amz-SignedHeaders") ?? "").split(";");

    expect(`${url.host}${url.pathname}`).toContain("charts");
    expect(url.pathname.endsWith(`/${FILE_PATH}`)).toBe(true);
    expect(parameterNames.filter((name) => name.startsWith("x-amz-checksum"))).toEqual([]);
    expect(parameterNames).not.toContain("x-amz-sdk-checksum-algorithm");
    expect(signedHeaders).toContain("content-type");
    expect(url.searchParams.get("X-Amz-Expires")).toBe("600");
  });

  it("should presign a download URL for the bucket and key with the requested expiry", async () => {
    const url = new URL(await buildS3Driver().getDownloadUrl(FILE_PATH, 3600));

    expect(`${url.host}${url.pathname}`).toContain("charts");
    expect(url.pathname.endsWith(`/${FILE_PATH}`)).toBe(true);
    expect(url.searchParams.get("X-Amz-Expires")).toBe("3600");
    expect(url.searchParams.get("X-Amz-Signature")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("local storage root", () => {
  let parentDir: string;
  let storageDir: string;

  beforeAll(async () => {
    parentDir = await mkdtemp(join(tmpdir(), "storage-root-test-"));
    storageDir = join(parentDir, "storage");
    await mkdir(join(parentDir, "storage-x"), { recursive: true });
    await writeFile(join(parentDir, "storage-x", "secret.txt"), "sibling");
    await writeFile(join(parentDir, "outside.txt"), "outside");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  afterAll(async () => {
    await rm(parentDir, { recursive: true, force: true });
  });

  it("should read and write under a root given with a trailing slash", async () => {
    vi.stubEnv("LOCAL_STORAGE_DIR", `${storageDir}/`);

    await writeLocalFile(FILE_PATH, BYTES);

    expect(new Uint8Array(await readLocalFile(FILE_PATH))).toEqual(BYTES);
    expect(new Uint8Array(await readFile(join(storageDir, FILE_PATH)))).toEqual(BYTES);
  });

  it("should read and write under a relative root", async () => {
    const relativeRoot = relative(process.cwd(), storageDir);

    vi.stubEnv("LOCAL_STORAGE_DIR", relativeRoot);
    await writeLocalFile("organizations/org-1/relative.png", BYTES);

    expect(relativeRoot.startsWith("/")).toBe(false);
    expect(
      new Uint8Array(await readFile(join(storageDir, "organizations/org-1/relative.png"))),
    ).toEqual(BYTES);
  });

  it("should read and write when the root is the current directory", async () => {
    const cwdSpy = vi.spyOn(process, "cwd").mockReturnValue(storageDir);

    vi.stubEnv("LOCAL_STORAGE_DIR", ".");

    try {
      await writeLocalFile("organizations/org-1/dot.png", BYTES);

      expect(new Uint8Array(await readLocalFile("organizations/org-1/dot.png"))).toEqual(BYTES);
    } finally {
      cwdSpy.mockRestore();
    }
  });

  it("should reject a path that climbs out of the root or into a sibling sharing its prefix", async () => {
    vi.stubEnv("LOCAL_STORAGE_DIR", `${storageDir}/`);

    const attempts = [
      "../outside.txt",
      "organizations/../../outside.txt",
      "../storage-x/secret.txt",
      join(parentDir, "outside.txt"),
      "",
      ".",
    ];

    for (const path of attempts) {
      await expect(readLocalFile(path)).rejects.toThrow("Invalid storage path");
      await expect(writeLocalFile(path, BYTES)).rejects.toThrow("Invalid storage path");
    }

    expect(await readFile(join(parentDir, "storage-x", "secret.txt"), "utf8")).toBe("sibling");
    expect(await readFile(join(parentDir, "outside.txt"), "utf8")).toBe("outside");
  });
});
