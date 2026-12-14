import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { getUserSettings, updateUserSettings } from "@/server/services/settings";
import { parseInput } from "./input";
import { authMiddleware } from "./middleware";

/** Returns the signed-in user's settings. */
const getUserSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => getUserSettings(context.database, context.actor));

/** Saves the signed-in user's settings. */
const updateUserSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({ oneTouchSongs: z.object({ songIds: z.array(z.string()) }).optional() }),
    ),
  )
  .handler(({ context, data }) => updateUserSettings(context.database, context.actor, data));

export { getUserSettingsFn, updateUserSettingsFn };
