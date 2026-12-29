// @vitest-environment node
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Actor } from "@/server/services/access";
import {
  createSetlist,
  getSetlist,
  updateSetlist,
  updateSetlistSong,
} from "@/server/services/setlists";
import { createSong, updateSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { Setlist, SetlistVideoChange, Song } from "@/types";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { createFakeStorage, createTestOrganization } from "./helpers";
import type { TestOrganization } from "./helpers";

const DAY = 86_400_000;
const first = { youtubeId: "dQw4w9WgXcQ", startSeconds: 1234 };
const second = { youtubeId: "9bZkp7q19f0", startSeconds: 0 };

describe("a song's video", () => {
  let context: TestContext;
  let home: TestOrganization;
  let member: Actor;
  let song: Song;
  let past: Setlist;
  let playedFirst: Setlist;
  let sunday: Setlist;
  let nextWeek: Setlist;

  /** Makes a setlist some days from now that holds the song. */
  async function makeSetlist(days: number, videoChange?: SetlistVideoChange): Promise<Setlist> {
    const created = await createSetlist(context.database, member, {
      name: `Day ${days}`,
      date: new Date(Date.now() + days * DAY).toISOString(),
      organizationId: home.organizationId,
    });

    return updateSetlist(context.database, member, {
      setlistId: created.id,
      payload: {
        expectedUpdatedAt: created.updatedAt,
        songs: [{ songId: song.id, order: 1, key: "D", videoChange }],
      },
    });
  }

  const change = (setlist: Setlist, videoChange: SetlistVideoChange) =>
    updateSetlistSong(context.database, member, {
      setlistId: setlist.id,
      setlistSongId: setlist.songs[0].id,
      changes: { videoChange },
    });

  /** Reads what the team sees for the song in a setlist. */
  const see = async (setlist: Setlist) =>
    (await getSetlist(context.database, member, { setlistId: setlist.id })).songs[0].video;

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context);
    member = home.owner;
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  beforeEach(async () => {
    song = await createSong(context.database, member, {
      organizationId: home.organizationId,
      title: "Way Maker",
    });
    past = await makeSetlist(-14);
    sunday = await makeSetlist(3, { scope: "song", video: first, replaces: null });
    playedFirst = await makeSetlist(-7);
    nextWeek = await makeSetlist(10);
  });

  it("should show the first link in every setlist, also one made later", async () => {
    expect(await see(sunday)).toEqual(first);
    expect(await see(nextWeek)).toEqual(first);
    expect(await see(await makeSetlist(17))).toEqual(first);
  });

  it("should leave a past setlist without a video when the song gets its first one", async () => {
    expect(await see(past)).toBeUndefined();
  });

  it("should keep another link in the one setlist it was meant for", async () => {
    await change(nextWeek, { scope: "setlist", video: second });

    expect(await see(nextWeek)).toEqual(second);
    expect(await see(sunday)).toEqual(first);
  });

  it("should change coming setlists every time, and leave past ones as they were", async () => {
    await change(nextWeek, { scope: "song", video: second, replaces: first });

    expect(await see(nextWeek)).toEqual(second);
    expect(await see(sunday)).toEqual(second);
    expect(await see(playedFirst)).toEqual(first);
  });

  it("should count a setlist from earlier today as a coming one", async () => {
    const tonight = await makeSetlist(-0.5);

    await change(nextWeek, { scope: "song", video: second, replaces: first });

    expect(await see(tonight)).toEqual(second);
  });

  it("should leave a coming setlist's own video alone when the song's changes", async () => {
    const own = { youtubeId: "kJQP7kiw5Fk", startSeconds: 7 };

    await change(nextWeek, { scope: "setlist", video: own });
    await change(sunday, { scope: "song", video: second, replaces: first });

    expect(await see(nextWeek)).toEqual(own);
  });

  it("should take the video away in one setlist and bring it back", async () => {
    const without = await change(nextWeek, { scope: "setlist", video: null });

    expect(without.songs[0]).toMatchObject({ video: undefined, ownVideo: null });
    expect(await see(sunday)).toEqual(first);

    await change(nextWeek, { scope: "setlist", video: "song" });
    expect(await see(nextWeek)).toEqual(first);
  });

  it("should take the video away every time but keep it in past setlists", async () => {
    await change(sunday, { scope: "song", video: null, replaces: first });

    expect(await see(sunday)).toBeUndefined();
    expect(await see(nextWeek)).toBeUndefined();
    expect(await see(playedFirst)).toEqual(first);
  });

  it("should show the new video in a past setlist when it is changed every time from there", async () => {
    await change(past, { scope: "song", video: second, replaces: first });

    expect(await see(past)).toEqual(second);
  });

  it("must not replace a video the sender never saw", async () => {
    await change(sunday, { scope: "song", video: second, replaces: first });

    await expect(
      change(nextWeek, { scope: "song", video: null, replaces: first }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await see(nextWeek)).toEqual(second);
  });

  it("should accept the same save twice, for a retry after a lost answer", async () => {
    const save = { scope: "song", video: second, replaces: first } as const;

    await change(sunday, save);
    await change(sunday, save);

    expect(await see(sunday)).toEqual(second);
  });

  it("must not replace a start time the sender never saw", async () => {
    const corrected = { ...first, startSeconds: 1300 };

    await change(sunday, { scope: "song", video: corrected, replaces: first });

    await expect(
      change(nextWeek, {
        scope: "song",
        video: { ...first, startSeconds: 60 },
        replaces: first,
      }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await see(sunday)).toEqual(corrected);
  });

  it("must not replace a setlist's own video the sender never saw", async () => {
    const own = { ...first, startSeconds: 60 };
    const later = { ...first, startSeconds: 90 };

    await change(sunday, { scope: "setlist", video: own, replacesHere: "song" });

    await expect(
      change(sunday, { scope: "setlist", video: later, replacesHere: "song" }),
    ).rejects.toMatchObject({ code: "conflict" });
    await expect(
      change(sunday, { scope: "song", video: second, replaces: first, replacesHere: "song" }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await see(sunday)).toEqual(own);
    expect(await see(nextWeek)).toEqual(first);

    await change(sunday, { scope: "setlist", video: later, replacesHere: own });
    expect(await see(sunday)).toEqual(later);
  });

  it("should accept a setlist's own video twice, for a retry after a lost answer", async () => {
    const save = { scope: "setlist", video: null, replacesHere: "song" } as const;

    await change(sunday, save);
    await change(sunday, save);

    expect(await see(sunday)).toBeUndefined();
  });

  it("must not undo over a video the setlist got meanwhile", async () => {
    await change(sunday, { scope: "song", video: second, replaces: first, replacesHere: "song" });
    await change(sunday, { scope: "setlist", video: first, replacesHere: "song" });

    await expect(
      change(sunday, { scope: "song", video: null, replaces: second, replacesHere: "song" }),
    ).rejects.toMatchObject({ code: "conflict" });
    expect(await see(nextWeek)).toEqual(second);
  });

  it("should keep past setlists without a video that was away when they were played", async () => {
    await change(sunday, { scope: "song", video: null, replaces: first });

    const without = await makeSetlist(-3);

    await change(sunday, { scope: "song", video: second, replaces: null });

    expect(await see(without)).toBeUndefined();
    expect(await see(sunday)).toEqual(second);
  });

  it("should change it from the song's own page", async () => {
    const updated = await updateSong(context.database, member, {
      songId: song.id,
      patch: { videoChange: { video: second, replaces: first } },
    });

    expect(updated).toMatchObject({ video: second });
    expect(await see(nextWeek)).toEqual(second);
    expect(await see(playedFirst)).toEqual(first);
  });

  it("should undo a change made from a past setlist there too", async () => {
    await change(playedFirst, { scope: "song", video: second, replaces: first });
    await change(playedFirst, { scope: "song", video: first, replaces: second });

    expect(await see(playedFirst)).toEqual(first);
    expect(await see(sunday)).toEqual(first);
  });

  it("should give a setlist its own video back when the change for every time is undone", async () => {
    await change(nextWeek, { scope: "setlist", video: second });
    await change(nextWeek, { scope: "song", video: second, replaces: first });

    const undone = await change(nextWeek, {
      scope: "song",
      video: first,
      replaces: second,
      ownVideo: second,
    });

    expect(undone.songs[0]).toMatchObject({ video: second, ownVideo: second });
    expect(await see(sunday)).toEqual(first);
  });

  it("must not let a reorder from an old copy bring an old video back", async () => {
    await change(nextWeek, { scope: "setlist", video: second });

    const { updatedAt, songs } = await getSetlist(context.database, member, {
      setlistId: nextWeek.id,
    });
    const reordered = await updateSetlist(context.database, member, {
      setlistId: nextWeek.id,
      payload: {
        expectedUpdatedAt: updatedAt,
        songs: [{ ...songs[0], videoChange: { scope: "setlist", video: first } }],
      },
    });

    expect(reordered.songs[0].video).toEqual(second);
  });
});
