// @vitest-environment node
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { songFiles, songs } from "@/db/schema";
import type { Actor } from "@/server/services/access";
import { createSetlist, updateSetlist } from "@/server/services/setlists";
import { createSong, deleteSong, getSong, listSongs, updateSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import {
  addTestMember,
  createFakeStorage,
  createTestOrganization,
  createUploadedFile,
} from "./helpers";
import type { StorageCalls, TestOrganization } from "./helpers";

describe("songs", () => {
  let context: TestContext;
  let storageCalls: StorageCalls;
  let home: TestOrganization;
  let other: TestOrganization;
  let member: Actor;

  function listPaths(files: Array<{ path: string }> | undefined): string[] {
    return (files ?? []).map((file) => file.path);
  }

  beforeAll(async () => {
    context = await createTestContext();
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    member = await addTestMember(context, home.organizationId);
  });

  beforeEach(() => {
    const storage = createFakeStorage();

    storageCalls = storage.calls;
    setStorageForTests(storage.driver);
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should create a song with plain and keyed files in the shape the client expects", async () => {
    const plain = createUploadedFile(home.organizationId, "lyrics.pdf");
    const firstInG = createUploadedFile(home.organizationId, "chart-g-1.pdf");
    const secondInG = createUploadedFile(home.organizationId, "chart-g-2.pdf");
    const sectionOrder = [{ id: "section-1", type: "verse" as const, label: "Verse 1" }];
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Great Is Thy Faithfulness",
      artist: "Chisholm",
      files: [plain],
      keyedFiles: { G: [firstInG, secondInG] },
      defaultSectionOrder: sectionOrder,
    });
    const toStoredFile = (file: typeof plain) => ({
      id: file.id,
      name: file.name,
      path: file.path,
      type: "application/pdf",
      size: 1024,
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      title: "Great Is Thy Faithfulness",
      artist: "Chisholm",
      notes: "",
      files: [toStoredFile(plain)],
      keyedFiles: { G: [toStoredFile(firstInG), toStoredFile(secondInG)] },
      defaultSectionOrder: sectionOrder,
      keyHistory: [],
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
      updatedAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    });
    await expect(getSong(context.database, home.owner, { songId: created.id })).resolves.toEqual(
      created,
    );
  });

  it("should default the artist, notes, files and section order of a bare song", async () => {
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Bare Song",
    });

    expect(created).toMatchObject({ artist: "", notes: "", files: [], keyedFiles: {} });
    expect(created.defaultSectionOrder).toBeUndefined();
  });

  it("should let the database pick a file id when the client id is not a uuid", async () => {
    const file = { ...createUploadedFile(home.organizationId, "temp-id.pdf"), id: "temp-1" };
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Temp Id",
      files: [file],
    });

    expect(created.files?.[0].id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it("should keep a client file id once and let the database pick the id of a repeat in the same save", async () => {
    const sharedId = randomUUID();
    const first = { ...createUploadedFile(home.organizationId, "first.pdf"), id: sharedId };
    const second = { ...createUploadedFile(home.organizationId, "second.pdf"), id: sharedId };
    const third = { ...createUploadedFile(home.organizationId, "third.pdf"), id: sharedId };
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Repeated File Id",
      files: [first, second],
      keyedFiles: { G: [third] },
    });
    const ids = [...(created.files ?? []), ...(created.keyedFiles?.G ?? [])].map((file) => file.id);

    expect(listPaths(created.files)).toEqual([first.path, second.path]);
    expect(listPaths(created.keyedFiles?.G)).toEqual([third.path]);
    expect(ids[0]).toBe(sharedId);
    expect(new Set(ids).size).toBe(3);
    expect(ids.every((id) => /^[0-9a-f-]{36}$/.test(id))).toBe(true);
  });

  it("should list an organization's songs newest first", async () => {
    const organization = await createTestOrganization(context, "Ordering Church");
    const createdAtByTitle = {
      Middle: "2026-01-02T00:00:00.000Z",
      Newest: "2026-01-03T00:00:00.000Z",
      Oldest: "2026-01-01T00:00:00.000Z",
    };

    for (const [title, createdAt] of Object.entries(createdAtByTitle)) {
      const created = await createSong(context.database, organization.owner, {
        organizationId: organization.organizationId,
        title,
      });

      await context.database
        .update(songs)
        .set({ createdAt: new Date(createdAt) })
        .where(eq(songs.id, created.id));
    }

    const listed = await listSongs(context.database, organization.owner, {
      organizationId: organization.organizationId,
    });

    expect(listed.map((song) => [song.title, song.createdAt])).toEqual([
      ["Newest", createdAtByTitle.Newest],
      ["Middle", createdAtByTitle.Middle],
      ["Oldest", createdAtByTitle.Oldest],
    ]);
  });

  it("should derive key history from keyed setlist entries, newest setlist date first", async () => {
    const song = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "History Song",
    });
    const filler = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Filler Song",
    });
    const plans = [
      { name: "January", date: "2026-01-04T10:00:00.000Z", songs: [{ key: "G" }] },
      { name: "March", date: "2026-03-01T10:00:00.000Z", songs: [{ key: "A" }, { key: "Bb" }] },
      { name: "February", date: "2026-02-01T10:00:00.000Z", songs: [{ key: undefined }] },
    ];
    const saved = [];

    for (const plan of plans) {
      const setlist = await createSetlist(context.database, member, {
        name: plan.name,
        date: plan.date,
        organizationId: home.organizationId,
      });

      saved.push(
        await updateSetlist(context.database, member, {
          setlistId: setlist.id,
          payload: {
            expectedUpdatedAt: setlist.updatedAt,
            songs: [
              ...plan.songs.map((entry, index) => ({
                songId: song.id,
                order: index,
                key: entry.key,
              })),
              { songId: filler.id, order: plan.songs.length, key: "E" },
            ],
          },
        }),
      );
    }

    const [january, march] = saved;
    const loaded = await getSong(context.database, member, { songId: song.id });
    const listed = await listSongs(context.database, member, {
      organizationId: home.organizationId,
    });

    expect(loaded.keyHistory).toEqual([
      {
        id: march.songs[0].id,
        key: "A",
        playedAt: "2026-03-01T10:00:00.000Z",
        setlistId: march.id,
        setlistName: "March",
      },
      {
        id: march.songs[1].id,
        key: "Bb",
        playedAt: "2026-03-01T10:00:00.000Z",
        setlistId: march.id,
        setlistName: "March",
      },
      {
        id: january.songs[0].id,
        key: "G",
        playedAt: "2026-01-04T10:00:00.000Z",
        setlistId: january.id,
        setlistName: "January",
      },
    ]);
    expect(listed.find((candidate) => candidate.id === song.id)?.keyHistory).toEqual(
      loaded.keyHistory,
    );
  });

  it("should update plain fields, bump updatedAt and leave files alone when none are sent", async () => {
    const file = createUploadedFile(home.organizationId, "keep.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Before",
      keyedFiles: { C: [file] },
    });

    await new Promise((resolve) => setTimeout(resolve, 10));

    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: { title: "After", artist: "New Artist", notes: "Slow down at the bridge" },
    });

    expect(updated).toMatchObject({
      title: "After",
      artist: "New Artist",
      notes: "Slow down at the bridge",
      keyedFiles: created.keyedFiles,
    });
    expect(new Date(updated.updatedAt).getTime()).toBeGreaterThan(
      new Date(created.updatedAt).getTime(),
    );
    expect(storageCalls.removed).toEqual([]);
  });

  it("should reject an empty title on create and on update", async () => {
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Titled",
    });

    await expect(
      createSong(context.database, member, { organizationId: home.organizationId, title: " " }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      updateSong(context.database, member, { songId: created.id, patch: { title: "" } }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should insert, delete and move keyed files and remove the deleted objects from storage", async () => {
    const stays = createUploadedFile(home.organizationId, "stays.pdf");
    const moves = createUploadedFile(home.organizationId, "moves.pdf");
    const goes = createUploadedFile(home.organizationId, "goes.pdf");
    const arrives = createUploadedFile(home.organizationId, "arrives.pdf");
    const plain = createUploadedFile(home.organizationId, "plain.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Reconcile",
      files: [plain],
      keyedFiles: { G: [stays, moves, goes] },
    });
    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: { keyedFiles: { G: [stays], A: [arrives, { ...moves, name: "moved.pdf" }] } },
    });

    expect(listPaths(updated.keyedFiles?.G)).toEqual([stays.path]);
    expect(listPaths(updated.keyedFiles?.A)).toEqual([arrives.path, moves.path]);
    expect(updated.keyedFiles?.A?.[1]).toMatchObject({ id: moves.id, name: "moved.pdf" });
    expect(listPaths(updated.files)).toEqual([plain.path]);
    expect(storageCalls.removed).toEqual([[goes.path]]);
    await expect(getSong(context.database, member, { songId: created.id })).resolves.toEqual(
      updated,
    );
  });

  it("should keep every unchanged, renamed, moved and reordered file's id when a song is saved again", async () => {
    const plain = createUploadedFile(home.organizationId, "plain.pdf");
    const first = createUploadedFile(home.organizationId, "first.pdf");
    const second = createUploadedFile(home.organizationId, "second.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Stable Ids",
      files: [plain],
      keyedFiles: { G: [first, second] },
    });
    const untouched = await updateSong(context.database, member, {
      songId: created.id,
      patch: { title: "Stable Ids Again", files: created.files, keyedFiles: created.keyedFiles },
    });
    const rearranged = await updateSong(context.database, member, {
      songId: created.id,
      patch: {
        files: [],
        keyedFiles: { G: [second, { ...first, id: randomUUID(), name: "renamed.pdf" }], A: [plain] },
      },
    });

    expect(untouched.files?.map((file) => file.id)).toEqual([plain.id]);
    expect(untouched.keyedFiles?.G?.map((file) => file.id)).toEqual([first.id, second.id]);
    expect(rearranged.keyedFiles?.G?.map((file) => file.id)).toEqual([second.id, first.id]);
    expect(rearranged.keyedFiles?.A?.map((file) => file.id)).toEqual([plain.id]);
    expect(storageCalls.removed).toEqual([]);
  });

  it("should move a plain file under a key without deleting it", async () => {
    const file = createUploadedFile(home.organizationId, "legacy.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Plain To Keyed",
      files: [file],
    });
    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: { files: [], keyedFiles: { D: [file] } },
    });

    expect(updated.files).toEqual([]);
    expect(updated.keyedFiles?.D).toMatchObject([{ id: file.id, path: file.path }]);
    expect(storageCalls.removed).toEqual([]);
  });

  it("should reorder files inside a key", async () => {
    const first = createUploadedFile(home.organizationId, "page-1.pdf");
    const second = createUploadedFile(home.organizationId, "page-2.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Reorder Files",
      keyedFiles: { E: [first, second] },
    });
    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: { keyedFiles: { E: [second, first] } },
    });

    expect(listPaths(updated.keyedFiles?.E)).toEqual([second.path, first.path]);
  });

  it("should reject a new path outside the organization's upload folder and change nothing", async () => {
    const existing = createUploadedFile(home.organizationId, "existing.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Guarded",
      keyedFiles: { G: [existing] },
    });
    const badPaths = [
      createUploadedFile(other.organizationId, "theirs.pdf").path,
      `${home.organizationId}/legacy-layout.pdf`,
      `organizations/${home.organizationId}/../${other.organizationId}/climb.pdf`,
      `organizations/${home.organizationId}/`,
    ];

    for (const path of badPaths) {
      await expect(
        updateSong(context.database, member, {
          songId: created.id,
          patch: {
            title: "Should Not Stick",
            keyedFiles: { G: [{ ...existing, id: randomUUID(), path }] },
          },
        }),
      ).rejects.toMatchObject({ code: "invalid" });
    }

    await expect(
      createSong(context.database, member, {
        organizationId: home.organizationId,
        title: "Never Created",
        files: [{ ...existing, id: randomUUID(), path: badPaths[0] }],
      }),
    ).rejects.toMatchObject({ code: "invalid" });

    const listed = await listSongs(context.database, member, {
      organizationId: home.organizationId,
    });

    expect(listed.some((song) => song.title === "Never Created")).toBe(false);
    expect(storageCalls.removed).toEqual([]);
    await expect(getSong(context.database, member, { songId: created.id })).resolves.toEqual(
      created,
    );
  });

  it("should reject a file that is already attached to another song or listed twice", async () => {
    const shared = createUploadedFile(home.organizationId, "shared.pdf");

    await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Holder",
      files: [shared],
    });

    await expect(
      createSong(context.database, member, {
        organizationId: home.organizationId,
        title: "Borrower",
        files: [shared],
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      createSong(context.database, member, {
        organizationId: home.organizationId,
        title: "Doubled",
        files: [createUploadedFile(home.organizationId, "once.pdf")].flatMap((file) => [
          file,
          file,
        ]),
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should keep a stored path that predates the upload folder layout", async () => {
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Migrated",
    });
    const legacyPath = `${home.organizationId}/1700000000000-chart.pdf`;

    await context.database.insert(songFiles).values({
      songId: created.id,
      musicalKey: "G",
      name: "chart.pdf",
      path: legacyPath,
      contentType: "application/pdf",
    });

    const loaded = await getSong(context.database, member, { songId: created.id });
    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: { keyedFiles: { A: loaded.keyedFiles?.G } },
    });

    expect(listPaths(updated.keyedFiles?.A)).toEqual([legacyPath]);
  });

  it("should delete a song with its file rows and remove every file object from storage", async () => {
    const plain = createUploadedFile(home.organizationId, "plain.pdf");
    const keyed = createUploadedFile(home.organizationId, "keyed.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Doomed",
      files: [plain],
      keyedFiles: { F: [keyed] },
    });

    await deleteSong(context.database, member, { songId: created.id });

    const remaining = await context.database
      .select({ id: songFiles.id })
      .from(songFiles)
      .where(eq(songFiles.songId, created.id));

    expect(remaining).toEqual([]);
    expect(storageCalls.removed).toHaveLength(1);
    expect([...storageCalls.removed[0]].sort()).toEqual([plain.path, keyed.path].sort());
    await expect(getSong(context.database, member, { songId: created.id })).rejects.toMatchObject({
      code: "not_found",
    });
  });

  it("should refuse to list or create songs for a non-member", async () => {
    await expect(
      listSongs(context.database, member, { organizationId: other.organizationId }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      createSong(context.database, member, {
        organizationId: other.organizationId,
        title: "Intruder",
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("should answer not_found when a member of one organization reads or changes another's song by id", async () => {
    const file = createUploadedFile(other.organizationId, "theirs.pdf");
    const theirs = await createSong(context.database, other.owner, {
      organizationId: other.organizationId,
      title: "Their Song",
      keyedFiles: { G: [file] },
    });

    await expect(getSong(context.database, member, { songId: theirs.id })).rejects.toMatchObject({
      code: "not_found",
    });
    await expect(
      updateSong(context.database, member, {
        songId: theirs.id,
        patch: { title: "Hijacked", keyedFiles: {} },
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(deleteSong(context.database, member, { songId: theirs.id })).rejects.toMatchObject(
      { code: "not_found" },
    );
    await expect(getSong(context.database, member, { songId: "not-a-uuid" })).rejects.toMatchObject(
      { code: "not_found" },
    );
    expect(storageCalls.removed).toEqual([]);
    await expect(getSong(context.database, other.owner, { songId: theirs.id })).resolves.toEqual(
      theirs,
    );
  });
});
