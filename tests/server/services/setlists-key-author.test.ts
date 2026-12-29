// @vitest-environment node
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { user } from "@/db/schema";
import type { Actor } from "@/server/services/access";
import {
  createSetlist,
  getSetlist,
  updateSetlist,
  updateSetlistSong,
} from "@/server/services/setlists";
import { createSong } from "@/server/services/songs";
import { setStorageForTests } from "@/server/storage";
import type { KeyAuthor, Setlist, Song } from "@/types";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { addTestMember, createFakeStorage, createTestOrganization } from "./helpers";
import type { TestOrganization } from "./helpers";

describe("who set a song's key in a setlist", () => {
  let context: TestContext;
  let home: TestOrganization;
  let member: Actor;
  let firstSong: Song;
  let secondSong: Song;

  /** Makes a setlist whose owner put both songs in D. */
  async function createKeyedSetlist(): Promise<Setlist> {
    const created = await createSetlist(context.database, home.owner, {
      name: "Sunday",
      date: "2026-03-01T10:00:00.000Z",
      organizationId: home.organizationId,
    });

    return updateSetlist(context.database, home.owner, {
      setlistId: created.id,
      payload: {
        expectedUpdatedAt: created.updatedAt,
        songs: [
          { songId: firstSong.id, order: 0, key: "D" },
          { songId: secondSong.id, order: 1, key: "D" },
        ],
      },
    });
  }

  /** Sets the first song's key as someone. */
  const setKey = (actor: Actor, setlist: Setlist, key: string) =>
    updateSetlistSong(context.database, actor, {
      setlistId: setlist.id,
      setlistSongId: setlist.songs[0].id,
      changes: { key },
    });

  /** Reads who set the first song's key, the way someone sees it. */
  async function readAuthor(reader: Actor, setlist: Setlist): Promise<KeyAuthor | undefined> {
    const { songs } = await getSetlist(context.database, reader, { setlistId: setlist.id });

    return songs[0].keyAuthor;
  }

  beforeAll(async () => {
    context = await createTestContext();
    setStorageForTests(createFakeStorage().driver);
    home = await createTestOrganization(context, "Home Church");
    member = await addTestMember(context, home.organizationId);
    [firstSong, secondSong] = await Promise.all(
      ["First Song", "Second Song"].map((title) =>
        createSong(context.database, home.owner, { organizationId: home.organizationId, title }),
      ),
    );
  });

  afterAll(() => {
    setStorageForTests(undefined);
  });

  it("should name whoever picked a first key, with no key from before", async () => {
    const author = await readAuthor(member, await createKeyedSetlist());

    expect(author).toMatchObject({ name: "Home Church Owner", isYou: false });
    expect(author?.previousKey).toBeUndefined();
  });

  it("should tell everyone who changed a key and what it was, and only that person that it was them", async () => {
    const setlist = await createKeyedSetlist();

    await setKey(member, setlist, "E");

    await expect(readAuthor(member, setlist)).resolves.toMatchObject({
      isYou: true,
      previousKey: "D",
    });
    await expect(readAuthor(home.owner, setlist)).resolves.toMatchObject({
      name: "Test member",
      isYou: false,
      previousKey: "D",
    });
  });

  it("should leave nothing to undo once someone took their own change back", async () => {
    const setlist = await createKeyedSetlist();

    await setKey(member, setlist, "E");
    await setKey(member, setlist, "D");

    expect((await readAuthor(member, setlist))?.previousKey).toBeUndefined();
  });

  it("should call it a change when someone else puts the old key back", async () => {
    const setlist = await createKeyedSetlist();

    await setKey(member, setlist, "E");
    await setKey(home.owner, setlist, "D");

    await expect(readAuthor(member, setlist)).resolves.toMatchObject({
      name: "Home Church Owner",
      isYou: false,
      previousKey: "E",
    });
  });

  it("should not credit someone who saves a note, moves a song or picks the same key", async () => {
    const setlist = await createKeyedSetlist();
    const before = await readAuthor(home.owner, setlist);

    await updateSetlistSong(context.database, member, {
      setlistId: setlist.id,
      setlistSongId: setlist.songs[0].id,
      changes: { notes: "Open quietly" },
    });

    const renoted = await setKey(member, setlist, "D");
    const [first, second] = renoted.songs;

    await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload: {
        expectedUpdatedAt: renoted.updatedAt,
        songs: [
          { ...first, order: 0, notes: "Open loudly" },
          { ...second, order: 1, key: "G" },
        ],
      },
    });

    await expect(readAuthor(home.owner, setlist)).resolves.toEqual(before);
  });

  it("should credit a key that was changed in a whole song list", async () => {
    const setlist = await createKeyedSetlist();
    const [first, second] = setlist.songs;

    await updateSetlist(context.database, member, {
      setlistId: setlist.id,
      payload: {
        expectedUpdatedAt: setlist.updatedAt,
        songs: [{ ...first, key: "G" }, second],
      },
    });

    await expect(readAuthor(member, setlist)).resolves.toMatchObject({
      isYou: true,
      previousKey: "D",
    });
  });

  it("should have no author where the key was taken off", async () => {
    const setlist = await createKeyedSetlist();

    await setKey(member, setlist, "");

    await expect(readAuthor(member, setlist)).resolves.toBeUndefined();
  });

  it("should keep the change without a name once that person's account is gone", async () => {
    const leaver = await addTestMember(context, home.organizationId);
    const setlist = await createKeyedSetlist();

    await setKey(leaver, setlist, "E");
    await context.database.delete(user).where(eq(user.id, leaver.userId));

    const author = await readAuthor(member, setlist);

    expect(author).toMatchObject({ isYou: false, previousKey: "D" });
    expect(author?.name).toBeUndefined();
  });
});
