import { eq } from "drizzle-orm";
import type { Database } from "@/db/client";
import { userSettings } from "@/db/schema";
import { requireActor } from "./access";
import type { Actor } from "./access";
import { ServiceError } from "./errors";

type OneTouchSongs = { songIds: string[] };
type UserSettings = { userId: string; oneTouchSongs: OneTouchSongs };
type UserSettingsPatch = { oneTouchSongs?: OneTouchSongs };

function parseOneTouchSongs(value: unknown): OneTouchSongs {
  const songIds = (value as OneTouchSongs | undefined)?.songIds;

  if (!Array.isArray(songIds) || songIds.some((songId) => typeof songId !== "string")) {
    throw new ServiceError("invalid", "oneTouchSongs.songIds must be a list of song ids");
  }

  return { songIds };
}

/** Returns the actor's own settings, or the empty default when they have never saved any; nobody else's are reachable. */
async function getUserSettings(database: Database, actor: Actor): Promise<UserSettings> {
  requireActor(actor);

  const [row] = await database
    .select({ oneTouchSongs: userSettings.oneTouchSongs })
    .from(userSettings)
    .where(eq(userSettings.userId, actor.userId));

  return { userId: actor.userId, oneTouchSongs: row?.oneTouchSongs ?? { songIds: [] } };
}

/** Saves the actor's own settings, creating their row on the first write; nobody else's are reachable. */
async function updateUserSettings(
  database: Database,
  actor: Actor,
  patch: UserSettingsPatch,
): Promise<UserSettings> {
  requireActor(actor);

  if (patch.oneTouchSongs === undefined) {
    return getUserSettings(database, actor);
  }

  const oneTouchSongs = parseOneTouchSongs(patch.oneTouchSongs);
  const [row] = await database
    .insert(userSettings)
    .values({ userId: actor.userId, oneTouchSongs })
    .onConflictDoUpdate({
      target: userSettings.userId,
      set: { oneTouchSongs, updatedAt: new Date() },
    })
    .returning({ oneTouchSongs: userSettings.oneTouchSongs });

  return { userId: actor.userId, oneTouchSongs: row.oneTouchSongs };
}

export { getUserSettings, updateUserSettings };
export type { UserSettings, UserSettingsPatch };
