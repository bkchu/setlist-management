// @vitest-environment node
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Actor } from "@/server/services/access";
import {
  createSetlist,
  getSetlist,
  updateSetlist,
  updateSetlistSong,
} from "@/server/services/setlists";
import { createSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { Setlist, Song } from "@/types";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { addTestMember, createFakeStorage, createTestOrganization } from "./helpers";
import type { TestOrganization } from "./helpers";

describe("saves from a device holding an old copy of a setlist", () => {
  let context: TestContext;
  let home: TestOrganization;
  let other: TestOrganization;
  let member: Actor;
  let firstSong: Song;
  let secondSong: Song;
  let thirdSong: Song;

  async function createFilledSetlist(): Promise<Setlist> {
    const created = await createSetlist(context.database, member, {
      name: "Sunday",
      date: "2026-03-01T10:00:00.000Z",
      organizationId: home.organizationId,
    });

    return updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: {
        expectedUpdatedAt: created.updatedAt,
        songs: [
          { songId: firstSong.id, order: 1, key: "D", notes: "Open quietly" },
          { songId: secondSong.id, order: 2, key: "G" },
        ],
      },
    });
  }

  const read = (setlist: Setlist) =>
    getSetlist(context.database, member, { setlistId: setlist.id });

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context, "Home Church");
    other = await createTestOrganization(context, "Other Church");
    member = await addTestMember(context, home.organizationId);
    [firstSong, secondSong, thirdSong] = await Promise.all(
      ["First Song", "Second Song", "Third Song"].map((title) =>
        createSong(context.database, home.owner, { organizationId: home.organizationId, title }),
      ),
    );
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should keep Wednesday's key change and added song when an old copy saves a note on Thursday", async () => {
    const oldCopy = await createFilledSetlist();
    const [first, second] = oldCopy.songs;
    const rekeyed = await updateSetlistSong(context.database, home.owner, {
      setlistId: oldCopy.id,
      setlistSongId: first.id,
      changes: { key: "E" },
    });

    await updateSetlist(context.database, home.owner, {
      setlistId: oldCopy.id,
      payload: {
        expectedUpdatedAt: rekeyed.updatedAt,
        songs: [...rekeyed.songs, { songId: thirdSong.id, order: 3, key: "A" }],
      },
    });

    const saved = await updateSetlistSong(context.database, member, {
      setlistId: oldCopy.id,
      setlistSongId: second.id,
      changes: { notes: "Skip verse 2" },
    });

    expect(saved.songs.map((song) => [song.songId, song.key, song.notes])).toEqual([
      [firstSong.id, "E", "Open quietly"],
      [secondSong.id, "G", "Skip verse 2"],
      [thirdSong.id, "A", ""],
    ]);
    await expect(read(oldCopy)).resolves.toEqual(saved);
  });

  it("should change only the fields that were sent and clear a field sent empty", async () => {
    const setlist = await createFilledSetlist();
    const [first] = setlist.songs;
    const rekeyed = await updateSetlistSong(context.database, member, {
      setlistId: setlist.id,
      setlistSongId: first.id,
      changes: { key: "E" },
    });
    const cleared = await updateSetlistSong(context.database, member, {
      setlistId: setlist.id,
      setlistSongId: first.id,
      changes: { notes: "" },
    });

    expect(rekeyed.songs[0]).toMatchObject({ key: "E", notes: "Open quietly", order: 1 });
    expect(cleared.songs[0]).toMatchObject({ key: "E", notes: "", order: 1 });
  });

  it("should refuse a song list built from an old copy and leave the setlist unchanged", async () => {
    const oldCopy = await createFilledSetlist();
    const [first, second] = oldCopy.songs;

    await updateSetlistSong(context.database, home.owner, {
      setlistId: oldCopy.id,
      setlistSongId: first.id,
      changes: { key: "E" },
    });

    const current = await read(oldCopy);

    await expect(
      updateSetlist(context.database, member, {
        setlistId: oldCopy.id,
        payload: { expectedUpdatedAt: oldCopy.updatedAt, songs: [second, first] },
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(read(oldCopy)).resolves.toEqual(current);
  });

  it("should refuse a song list that does not say which copy it came from", async () => {
    const setlist = await createFilledSetlist();

    await expect(
      updateSetlist(context.database, member, {
        setlistId: setlist.id,
        payload: { songs: [] },
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(read(setlist)).resolves.toEqual(setlist);
  });

  it("should accept only one of two song lists built from the same copy", async () => {
    const setlist = await createFilledSetlist();
    const [first, second] = setlist.songs;
    const results = await Promise.allSettled(
      [[first], [second]].map((songs) =>
        updateSetlist(context.database, member, {
          setlistId: setlist.id,
          payload: { expectedUpdatedAt: setlist.updatedAt, songs },
        }),
      ),
    );

    expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
  });

  it("should let an old copy rename the setlist without touching its songs", async () => {
    const oldCopy = await createFilledSetlist();

    await updateSetlistSong(context.database, home.owner, {
      setlistId: oldCopy.id,
      setlistSongId: oldCopy.songs[0].id,
      changes: { key: "E" },
    });

    const current = await read(oldCopy);
    const renamed = await updateSetlist(context.database, member, {
      setlistId: oldCopy.id,
      payload: { name: "Easter" },
    });

    expect(renamed.name).toBe("Easter");
    expect(renamed.songs).toEqual(current.songs);
  });

  it("should refuse to edit a song that has since been removed from the setlist", async () => {
    const oldCopy = await createFilledSetlist();
    const [first, second] = oldCopy.songs;

    await updateSetlist(context.database, home.owner, {
      setlistId: oldCopy.id,
      payload: { expectedUpdatedAt: oldCopy.updatedAt, songs: [second] },
    });

    const current = await read(oldCopy);

    await expect(
      updateSetlistSong(context.database, member, {
        setlistId: oldCopy.id,
        setlistSongId: first.id,
        changes: { notes: "Too late" },
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(read(oldCopy)).resolves.toEqual(current);
  });

  it("should not edit a song through another setlist or another organization", async () => {
    const setlist = await createFilledSetlist();
    const neighbor = await createFilledSetlist();

    await expect(
      updateSetlistSong(context.database, member, {
        setlistId: neighbor.id,
        setlistSongId: setlist.songs[0].id,
        changes: { key: "A" },
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(
      updateSetlistSong(context.database, other.owner, {
        setlistId: setlist.id,
        setlistSongId: setlist.songs[0].id,
        changes: { key: "A" },
      }),
    ).rejects.toMatchObject({ code: "not_found" });
    await expect(read(setlist)).resolves.toEqual(setlist);
  });
});
