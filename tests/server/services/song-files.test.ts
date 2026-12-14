// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { songFiles } from "@/db/schema";
import type { Actor } from "@/server/services/access";
import {
  createSongFileUpload,
  getUploadPrefix,
  signSongFileUrls,
} from "@/server/services/song-files";
import { createSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import {
  addTestMember,
  createActor,
  createFakeStorage,
  createTestOrganization,
  createUploadedFile,
} from "./helpers";
import type { StorageCalls, TestOrganization } from "./helpers";

const EIGHT_HOURS_IN_SECONDS = 8 * 60 * 60;

describe("song-files", () => {
  let context: TestContext;
  let storageCalls: StorageCalls;
  let home: TestOrganization;
  let other: TestOrganization;
  let member: Actor;
  let savedPath: string;
  let legacyPath: string;
  let foreignSavedPath: string;

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    member = await addTestMember(context, home.organizationId);

    const saved = createUploadedFile(home.organizationId, "saved.pdf");
    const foreignSaved = createUploadedFile(other.organizationId, "foreign.pdf");
    const song = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Home Song",
      keyedFiles: { G: [saved] },
    });

    await createSong(context.database, other.owner, {
      organizationId: other.organizationId,
      title: "Foreign Song",
      files: [foreignSaved],
    });

    savedPath = saved.path;
    foreignSavedPath = foreignSaved.path;
    legacyPath = `${home.organizationId}/1700000000000-legacy.pdf`;

    await context.database.insert(songFiles).values({
      songId: song.id,
      name: "legacy.pdf",
      path: legacyPath,
      contentType: "application/pdf",
    });
  });

  beforeEach(() => {
    const storage = createFakeStorage();

    storageCalls = storage.calls;
    setStorageForTests(storage.driver);
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should build the upload prefix from the organization id", () => {
    expect(getUploadPrefix("abc")).toBe("organizations/abc/");
  });

  it("should hand a member an upload url for a random path that keeps a sanitized extension", async () => {
    const upload = await createSongFileUpload(context.database, member, {
      organizationId: home.organizationId,
      fileName: "../My Chart (final).P!DF",
      contentType: "application/pdf",
    });
    const pathPattern = new RegExp(`^organizations/${home.organizationId}/[0-9a-f-]{36}\\.pdf$`);

    expect(upload.path).toMatch(pathPattern);
    expect(upload.uploadUrl).toBe(`https://storage.test/upload/${upload.path}`);
    expect(storageCalls.uploads).toEqual([{ path: upload.path, contentType: "application/pdf" }]);
  });

  it("should leave the extension off when the file name has none", async () => {
    const upload = await createSongFileUpload(context.database, member, {
      organizationId: home.organizationId,
      fileName: "chart",
      contentType: "image/png",
    });

    expect(upload.path).toMatch(/\/[0-9a-f-]{36}$/);
  });

  it("should refuse an upload for a non-member or without a content type", async () => {
    await expect(
      createSongFileUpload(context.database, member, {
        organizationId: other.organizationId,
        fileName: "chart.pdf",
        contentType: "application/pdf",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      createSongFileUpload(context.database, member, {
        organizationId: home.organizationId,
        fileName: "chart.pdf",
        contentType: "",
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(storageCalls.uploads).toEqual([]);
  });

  it("should sign saved paths, legacy saved paths and unsaved uploads in the member's own folder", async () => {
    const pendingPath = createUploadedFile(home.organizationId, "pending.pdf").path;
    const urls = await signSongFileUrls(context.database, member, {
      paths: [savedPath, legacyPath, pendingPath, savedPath],
      expiresInSeconds: 3600,
    });

    expect(urls).toEqual({
      [savedPath]: `https://storage.test/download/${savedPath}?expires=3600`,
      [legacyPath]: `https://storage.test/download/${legacyPath}?expires=3600`,
      [pendingPath]: `https://storage.test/download/${pendingPath}?expires=3600`,
    });
  });

  it("should sign the allowed paths and leave out every path of another organization", async () => {
    const foreignPendingPath = createUploadedFile(other.organizationId, "pending.pdf").path;
    const climbingPath = `organizations/${home.organizationId}/../${other.organizationId}/x.pdf`;
    const disallowed = [
      foreignSavedPath,
      foreignPendingPath,
      climbingPath,
      "unknown/path.pdf",
      `${other.organizationId}/legacy-not-saved.pdf`,
    ];
    const urls = await signSongFileUrls(context.database, member, {
      paths: [savedPath, ...disallowed, legacyPath],
      expiresInSeconds: 3600,
    });

    expect(urls).toEqual({
      [savedPath]: `https://storage.test/download/${savedPath}?expires=3600`,
      [legacyPath]: `https://storage.test/download/${legacyPath}?expires=3600`,
    });
    expect(storageCalls.downloads.map((call) => call.path)).toEqual([savedPath, legacyPath]);
  });

  it("should return nothing and sign nothing when no path is allowed", async () => {
    await expect(
      signSongFileUrls(context.database, member, {
        paths: [foreignSavedPath, "unknown/path.pdf"],
        expiresInSeconds: 3600,
      }),
    ).resolves.toEqual({});
    expect(storageCalls.downloads).toEqual([]);
  });

  it("should sign nothing for a user with no organization", async () => {
    const loner = await createActor(context);

    await expect(
      signSongFileUrls(context.database, loner, { paths: [savedPath], expiresInSeconds: 60 }),
    ).resolves.toEqual({});
    await expect(
      signSongFileUrls(context.database, loner, { paths: [], expiresInSeconds: 60 }),
    ).resolves.toEqual({});
    expect(storageCalls.downloads).toEqual([]);
  });

  it("should reject malformed input instead of skipping it", async () => {
    const tooMany = Array.from({ length: 501 }, (_unused, index) => `unknown/${index}.pdf`);

    await expect(
      signSongFileUrls(context.database, member, { paths: tooMany, expiresInSeconds: 60 }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      signSongFileUrls(context.database, member, {
        paths: [savedPath, 7] as unknown as string[],
        expiresInSeconds: 60,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      signSongFileUrls(context.database, member, {
        paths: "organizations" as unknown as string[],
        expiresInSeconds: 60,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    expect(storageCalls.downloads).toEqual([]);
  });

  it("should cap the expiry at eight hours and reject a non-positive one", async () => {
    await signSongFileUrls(context.database, member, {
      paths: [savedPath],
      expiresInSeconds: 7 * 24 * 60 * 60,
    });

    expect(storageCalls.downloads).toEqual([
      { path: savedPath, expiresInSeconds: EIGHT_HOURS_IN_SECONDS },
    ]);
    await expect(
      signSongFileUrls(context.database, member, { paths: [savedPath], expiresInSeconds: 0 }),
    ).rejects.toMatchObject({ code: "invalid" });
  });
});
