// @vitest-environment node
import { randomUUID } from "node:crypto";
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/server/services/access";
import {
  createSetlist,
  deleteSetlist,
  getSetlist,
  listSetlists,
  updateSetlist,
} from "@/server/services/setlists";
import { createSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { Setlist, Song } from "@/types";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import {
  addTestMember,
  createFakeStorage,
  createTestOrganization,
  createUploadedFile,
} from "./helpers";
import type { TestOrganization } from "./helpers";

const FAILING_NOTES = "fail-this-insert";

describe("setlists", () => {
  let context: TestContext;
  let home: TestOrganization;
  let other: TestOrganization;
  let member: Actor;
  let firstSong: Song;
  let secondSong: Song;
  let thirdSong: Song;
  let foreignSong: Song;

  async function createFilledSetlist(name: string): Promise<Setlist> {
    const created = await createSetlist(context.database, member, {
      name,
      date: "2026-03-01T10:00:00.000Z",
      organizationId: home.organizationId,
    });

    return updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: {
        expectedUpdatedAt: created.updatedAt,
        songs: [
          { songId: firstSong.id, order: 0, key: "G", notes: "Open quietly" },
          { songId: secondSong.id, order: 1, key: "D" },
          { songId: thirdSong.id, order: 2 },
        ],
      },
    });
  }

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    member = await addTestMember(context, home.organizationId);
    firstSong = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title: "First Song",
      artist: "First Artist",
      keyedFiles: { G: [createUploadedFile(home.organizationId, "first-g.pdf")] },
    });
    secondSong = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title: "Second Song",
    });
    thirdSong = await createSong(context.database, home.owner, {
      organizationId: home.organizationId,
      title: "Third Song",
    });
    foreignSong = await createSong(context.database, other.owner, {
      organizationId: other.organizationId,
      title: "Foreign Song",
    });
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should create an empty setlist for a plain member", async () => {
    const created = await createSetlist(context.database, member, {
      name: "Easter Sunday",
      date: "2026-04-05T09:00:00.000Z",
      organizationId: home.organizationId,
    });

    expect(created).toEqual({
      id: expect.stringMatching(/^[0-9a-f-]{36}$/),
      name: "Easter Sunday",
      date: "2026-04-05T09:00:00.000Z",
      songs: [],
      createdAt: expect.any(String),
      updatedAt: expect.any(String),
    });
    await expect(
      getSetlist(context.database, home.owner, { setlistId: created.id }),
    ).resolves.toEqual(created);
  });

  it("should reject a setlist without a name or with an unreadable date", async () => {
    await expect(
      createSetlist(context.database, member, {
        name: "  ",
        date: "2026-04-05T09:00:00.000Z",
        organizationId: home.organizationId,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(
      createSetlist(context.database, member, {
        name: "Bad Date",
        date: "not a date",
        organizationId: home.organizationId,
      }),
    ).rejects.toMatchObject({ code: "invalid" });
  });

  it("should list setlists latest date first", async () => {
    const organization = await createTestOrganization(context, "Ordering Church");
    const dates = ["2026-01-10", "2026-03-10", "2026-02-10"];

    for (const date of dates) {
      await createSetlist(context.database, organization.owner, {
        name: date,
        date: `${date}T10:00:00.000Z`,
        organizationId: organization.organizationId,
      });
    }

    const listed = await listSetlists(context.database, organization.owner, {
      organizationId: organization.organizationId,
    });

    expect(listed.map((setlist) => setlist.name)).toEqual([
      "2026-03-10",
      "2026-02-10",
      "2026-01-10",
    ]);
  });

  it("should return songs in position order with the nested song and its keyed files", async () => {
    const setlist = await createFilledSetlist("Nested Songs");
    const listed = await listSetlists(context.database, member, {
      organizationId: home.organizationId,
    });

    expect(setlist.songs.map((song) => song.title)).toEqual([
      "First Song",
      "Second Song",
      "Third Song",
    ]);
    expect(setlist.songs[0]).toEqual({
      id: expect.any(String),
      songId: firstSong.id,
      title: "First Song",
      artist: "First Artist",
      key: "G",
      keyAuthor: { name: "Test member", isYou: true, setAt: expect.any(String) },
      notes: "Open quietly",
      order: 0,
      sectionOrder: undefined,
      song: {
        id: firstSong.id,
        title: "First Song",
        artist: "First Artist",
        notes: "",
        files: [],
        keyedFiles: firstSong.keyedFiles,
        defaultSectionOrder: undefined,
        createdAt: firstSong.createdAt,
        updatedAt: firstSong.updatedAt,
      },
    });
    expect(setlist.songs[2]).toMatchObject({ key: "", notes: "", order: 2 });
    expect(listed.find((candidate) => candidate.id === setlist.id)).toEqual(setlist);
  });

  it("should keep the same song twice in one setlist", async () => {
    const created = await createSetlist(context.database, member, {
      name: "Reprise",
      date: "2026-03-08T10:00:00.000Z",
      organizationId: home.organizationId,
    });
    const saved = await updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: {
        expectedUpdatedAt: created.updatedAt,
        songs: [
          { songId: firstSong.id, order: 0, key: "G" },
          { songId: secondSong.id, order: 1 },
          { songId: firstSong.id, order: 2, key: "A" },
        ],
      },
    });
    const savedAgain = await updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: { expectedUpdatedAt: saved.updatedAt, songs: saved.songs },
    });

    expect(saved.songs.map((song) => [song.songId, song.key])).toEqual([
      [firstSong.id, "G"],
      [secondSong.id, ""],
      [firstSong.id, "A"],
    ]);
    expect(new Set(saved.songs.map((song) => song.id)).size).toBe(3);
    expect(savedAgain.songs).toEqual(saved.songs);
  });

  it("should reorder songs by row id and keep each row's id", async () => {
    const setlist = await createFilledSetlist("Reorder");
    const [first, second, third] = setlist.songs;
    const reordered = await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload: {
        expectedUpdatedAt: setlist.updatedAt,
        songs: [
          { ...third, order: 0 },
          { ...first, order: 1 },
          { ...second, order: 2, key: "E", notes: "Capo 2" },
        ],
      },
    });

    expect(reordered.songs.map((song) => song.id)).toEqual([third.id, first.id, second.id]);
    expect(reordered.songs.map((song) => song.order)).toEqual([0, 1, 2]);
    expect(reordered.songs[2]).toMatchObject({ key: "E", notes: "Capo 2" });
  });

  it("should delete rows missing from the payload and insert rows with unknown ids", async () => {
    const setlist = await createFilledSetlist("Remove And Add");
    const [first, , third] = setlist.songs;
    const clientId = randomUUID();
    const payload = {
      expectedUpdatedAt: setlist.updatedAt,
      songs: [
        { ...first, order: 0 },
        { ...third, order: 1 },
        { id: clientId, songId: secondSong.id, order: 2, key: "C" },
        { id: "temp-row", songId: secondSong.id, order: 3 },
      ],
    };
    const saved = await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload,
    });

    expect(saved.songs.map((song) => song.id).slice(0, 3)).toEqual([first.id, third.id, clientId]);
    expect(saved.songs[3].id).toMatch(/^[0-9a-f-]{36}$/);
    expect(saved.songs.map((song) => song.songId)).toEqual([
      firstSong.id,
      thirdSong.id,
      secondSong.id,
      secondSong.id,
    ]);
  });

  it("should not take over another setlist's row when a new row reuses its id", async () => {
    const source = await createFilledSetlist("Id Source");
    const target = await createSetlist(context.database, member, {
      name: "Id Target",
      date: "2026-03-09T10:00:00.000Z",
      organizationId: home.organizationId,
    });
    const saved = await updateSetlist(context.database, member, {
      setlistId: target.id,
      payload: {
        expectedUpdatedAt: target.updatedAt,
        songs: [{ id: source.songs[0].id, songId: thirdSong.id, order: 0 }],
      },
    });

    expect(saved.songs).toHaveLength(1);
    expect(saved.songs[0].id).not.toBe(source.songs[0].id);
    await expect(getSetlist(context.database, member, { setlistId: source.id })).resolves.toEqual(
      source,
    );
  });

  it("should reject a song from another organization and leave the setlist unchanged", async () => {
    const setlist = await createFilledSetlist("Atomic Validation");
    const [first, second] = setlist.songs;

    await expect(
      updateSetlist(context.database, member, {
        setlistId: setlist.id,
        payload: {
          name: "Renamed",
          date: "2027-01-01T00:00:00.000Z",
          expectedUpdatedAt: setlist.updatedAt,
          songs: [
            { ...second, order: 0, key: "F" },
            { ...first, order: 1 },
            { songId: foreignSong.id, order: 2 },
          ],
        },
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(getSetlist(context.database, member, { setlistId: setlist.id })).resolves.toEqual(
      setlist,
    );
  });

  it("should roll back the rename, deletes and updates when the final insert fails", async () => {
    await context.database.execute(sql`
      CREATE FUNCTION fail_marked_setlist_song() RETURNS trigger AS $$
      BEGIN
        IF NEW.notes = ${sql.raw(`'${FAILING_NOTES}'`)} THEN
          RAISE EXCEPTION 'forced insert failure';
        END IF;

        RETURN NEW;
      END;
      $$ LANGUAGE plpgsql
    `);
    await context.database.execute(sql`
      CREATE TRIGGER fail_marked_setlist_song BEFORE INSERT ON setlist_songs
      FOR EACH ROW EXECUTE FUNCTION fail_marked_setlist_song()
    `);

    const setlist = await createFilledSetlist("Atomic Insert");
    const [first, second] = setlist.songs;

    await expect(
      updateSetlist(context.database, member, {
        setlistId: setlist.id,
        payload: {
          name: "Renamed",
          expectedUpdatedAt: setlist.updatedAt,
          songs: [
            { ...second, order: 0, key: "F" },
            { ...first, order: 1 },
            { songId: secondSong.id, order: 2, notes: FAILING_NOTES },
          ],
        },
      }),
    ).rejects.toMatchObject({
      cause: { message: expect.stringContaining("forced insert failure") },
    });
    await expect(getSetlist(context.database, member, { setlistId: setlist.id })).resolves.toEqual(
      setlist,
    );
  });

  it("should bump updatedAt on every update, even one that changes nothing", async () => {
    const setlist = await createFilledSetlist("Touch");

    await new Promise((resolve) => setTimeout(resolve, 10));

    const touched = await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload: {},
    });

    expect(new Date(touched.updatedAt).getTime()).toBeGreaterThan(
      new Date(setlist.updatedAt).getTime(),
    );
    expect({ ...touched, updatedAt: setlist.updatedAt }).toEqual(setlist);
  });

  it("should update the name and date without touching songs when none are sent", async () => {
    const setlist = await createFilledSetlist("Metadata Only");
    const renamed = await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload: { name: "Metadata Changed", date: "2026-06-07T10:00:00.000Z" },
    });

    expect(renamed).toMatchObject({ name: "Metadata Changed", date: "2026-06-07T10:00:00.000Z" });
    expect(renamed.songs).toEqual(setlist.songs);
  });

  it("should delete a setlist for a member", async () => {
    const setlist = await createFilledSetlist("Short Lived");

    await deleteSetlist(context.database, member, { setlistId: setlist.id });

    await expect(
      getSetlist(context.database, member, { setlistId: setlist.id }),
    ).rejects.toMatchObject({ code: "not_found" });
  });

  it("should refuse to list or create setlists for a non-member", async () => {
    await expect(
      listSetlists(context.database, other.owner, { organizationId: home.organizationId }),
    ).rejects.toMatchObject({ code: "forbidden" });
    await expect(
      createSetlist(context.database, other.owner, {
        name: "Intruder",
        date: "2026-04-05T09:00:00.000Z",
        organizationId: home.organizationId,
      }),
    ).rejects.toMatchObject({ code: "forbidden" });
  });

  it("should answer not_found when a non-member reads, updates or deletes a setlist by id", async () => {
    const setlist = await createFilledSetlist("Private");

    await expect(
      getSetlist(context.database, other.owner, { setlistId: setlist.id }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      updateSetlist(context.database, other.owner, {
        setlistId: setlist.id,
        payload: { name: "Hijacked", songs: [] },
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      deleteSetlist(context.database, other.owner, { setlistId: setlist.id }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(
      getSetlist(context.database, member, { setlistId: "not-a-uuid" }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(getSetlist(context.database, member, { setlistId: setlist.id })).resolves.toEqual(
      setlist,
    );
  });
});
