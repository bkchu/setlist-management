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

  it("should add and remove only the named files and delete the removed objects from storage", async () => {
    const stays = createUploadedFile(home.organizationId, "stays.pdf");
    const goes = createUploadedFile(home.organizationId, "goes.pdf");
    const plain = createUploadedFile(home.organizationId, "plain.pdf");
    const arrivals = ["page-1.pdf", "page-2.pdf"].map((name) =>
      createUploadedFile(home.organizationId, name),
    );
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Changed Files",
      files: [plain],
      keyedFiles: { G: [goes, stays] },
    });
    const updated = await updateSong(context.database, member, {
      songId: created.id,
      patch: {
        addFiles: arrivals.map((file) => ({ musicalKey: "G", file })),
        removeFilePaths: [goes.path],
      },
    });

    expect(listPaths(updated.keyedFiles?.G)).toEqual([
      stays.path,
      arrivals[0].path,
      arrivals[1].path,
    ]);
    expect(updated.keyedFiles?.G?.[0]).toEqual(created.keyedFiles?.G?.[1]);
    expect(updated.files).toEqual(created.files);
    expect(storageCalls.removed).toEqual([[goes.path]]);
    await expect(getSong(context.database, member, { songId: created.id })).resolves.toEqual(
      updated,
    );
  });

  it("should keep a chart added since an old copy was loaded, whatever that copy saves", async () => {
    const chartInD = createUploadedFile(home.organizationId, "d.pdf");
    const chartInE = createUploadedFile(home.organizationId, "e.pdf");
    const chartInG = createUploadedFile(home.organizationId, "g.pdf");
    const oldCopy = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Amazng Grace",
      keyedFiles: { D: [chartInD] },
    });

    await updateSong(context.database, home.owner, {
      songId: oldCopy.id,
      patch: { addFiles: [{ musicalKey: "E", file: chartInE }] },
    });
    await updateSong(context.database, member, {
      songId: oldCopy.id,
      patch: { title: "Amazing Grace" },
    });
    await updateSong(context.database, member, {
      songId: oldCopy.id,
      patch: { addFiles: [{ musicalKey: "G", file: chartInG }] },
    });

    const saved = await updateSong(context.database, member, {
      songId: oldCopy.id,
      patch: { removeFilePaths: [chartInD.path] },
    });

    expect(saved.title).toBe("Amazing Grace");
    expect(Object.keys(saved.keyedFiles ?? {}).sort()).toEqual(["E", "G"]);
    expect(storageCalls.removed).toEqual([[chartInD.path]]);
  });

  it("should accept removing a file that someone else already removed", async () => {
    const file = createUploadedFile(home.organizationId, "gone.pdf");
    const created = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Removed Twice",
      keyedFiles: { G: [file] },
    });
    const remove = () =>
      updateSong(context.database, member, {
        songId: created.id,
        patch: { removeFilePaths: [file.path] },
      });

    await remove();
    await expect(remove()).resolves.toMatchObject({ keyedFiles: {} });
    expect(storageCalls.removed).toEqual([[file.path]]);
  });

  it("should not remove another song's file", async () => {
    const file = createUploadedFile(home.organizationId, "neighbor.pdf");
    const [holder, neighbor] = await Promise.all(
      [{ G: [file] }, {}].map((keyedFiles, index) =>
        createSong(context.database, member, {
          organizationId: home.organizationId,
          title: `Neighbor ${index}`,
          keyedFiles,
        }),
      ),
    );

    await updateSong(context.database, member, {
      songId: neighbor.id,
      patch: { removeFilePaths: [file.path] },
    });

    await expect(getSong(context.database, member, { songId: holder.id })).resolves.toEqual(holder);
    expect(storageCalls.removed).toEqual([]);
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
            addFiles: [{ musicalKey: "G", file: { ...existing, id: randomUUID(), path } }],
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

  it("should remove a stored path that predates the upload folder layout", async () => {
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
      patch: { removeFilePaths: listPaths(loaded.keyedFiles?.G) },
    });

    expect(updated.keyedFiles).toEqual({});
    expect(storageCalls.removed).toEqual([[legacyPath]]);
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
        patch: { title: "Hijacked", removeFilePaths: [file.path] },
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
