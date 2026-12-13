// @vitest-environment node
import { beforeAll, describe, expect, it } from "vitest";
import { userSettings } from "@/db/schema";
import { getUserSettings, updateUserSettings } from "@/server/services/settings";
import { createTestContext } from "../test-db";
import type { TestContext } from "../test-db";
import { createActor } from "./helpers";

describe("settings", () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestContext();
  });

  it("should return the empty default for a user who never saved settings", async () => {
    const actor = await createActor(context);

    await expect(getUserSettings(context.database, actor)).resolves.toEqual({
      userId: actor.userId,
      oneTouchSongs: { songIds: [] },
    });
  });

  it("should create the row on the first write and overwrite it on the next", async () => {
    const actor = await createActor(context);
    const first = await updateUserSettings(context.database, actor, {
      oneTouchSongs: { songIds: ["song-1", "song-2"] },
    });
    const second = await updateUserSettings(context.database, actor, {
      oneTouchSongs: { songIds: ["song-3"] },
    });
    const rows = await context.database.select().from(userSettings);

    expect(first).toEqual({
      userId: actor.userId,
      oneTouchSongs: { songIds: ["song-1", "song-2"] },
    });
    expect(second).toEqual({ userId: actor.userId, oneTouchSongs: { songIds: ["song-3"] } });
    expect(rows.filter((row) => row.userId === actor.userId)).toHaveLength(1);
    await expect(getUserSettings(context.database, actor)).resolves.toEqual(second);
  });

  it("should keep each user's settings separate", async () => {
    const first = await createActor(context);
    const second = await createActor(context);

    await updateUserSettings(context.database, first, { oneTouchSongs: { songIds: ["mine"] } });
    await updateUserSettings(context.database, second, { oneTouchSongs: { songIds: ["theirs"] } });

    await expect(getUserSettings(context.database, first)).resolves.toMatchObject({
      oneTouchSongs: { songIds: ["mine"] },
    });
    await expect(getUserSettings(context.database, second)).resolves.toMatchObject({
      oneTouchSongs: { songIds: ["theirs"] },
    });
  });

  it("should change nothing for an empty patch", async () => {
    const actor = await createActor(context);

    await updateUserSettings(context.database, actor, { oneTouchSongs: { songIds: ["kept"] } });

    await expect(updateUserSettings(context.database, actor, {})).resolves.toEqual({
      userId: actor.userId,
      oneTouchSongs: { songIds: ["kept"] },
    });
  });

  it("should reject song ids that are not a list of strings and an actor without a user id", async () => {
    const actor = await createActor(context);

    await expect(
      updateUserSettings(context.database, actor, {
        oneTouchSongs: { songIds: [1, 2] as unknown as string[] },
      }),
    ).rejects.toMatchObject({ code: "invalid" });
    await expect(getUserSettings(context.database, { userId: "" })).rejects.toMatchObject({
      code: "unauthorized",
    });
  });
});
