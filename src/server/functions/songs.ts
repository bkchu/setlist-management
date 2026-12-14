import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createSong, deleteSong, getSong, listSongs, updateSong } from "@/server/services/songs";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";
import { sectionOrderSchema, songFilePartsSchema } from "./song-schemas";

const songInput = parseInput(z.object({ songId: idSchema }));

/** Lists an organization's songs for one of its members. */
const listSongsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema })))
  .handler(({ context, data }) => listSongs(context.database, context.actor, data));

/** Returns one song with its chart files and key history. */
const getSongFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(songInput)
  .handler(({ context, data }) => getSong(context.database, context.actor, data));

/** Creates a song with its uploaded chart files. */
const createSongFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        organizationId: idSchema,
        title: z.string(),
        artist: z.string().optional(),
        notes: z.string().optional(),
        defaultSectionOrder: sectionOrderSchema.optional(),
        ...songFilePartsSchema,
      }),
    ),
  )
  .handler(({ context, data }) => createSong(context.database, context.actor, data));

/** Updates a song's fields and makes its stored chart files match the ones sent. */
const updateSongFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        songId: idSchema,
        patch: z.object({
          title: z.string().optional(),
          artist: z.string().optional(),
          notes: z.string().optional(),
          defaultSectionOrder: sectionOrderSchema.optional(),
          ...songFilePartsSchema,
        }),
      }),
    ),
  )
  .handler(({ context, data }) => updateSong(context.database, context.actor, data));

/** Deletes a song, its setlist entries and its stored chart files. */
const deleteSongFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(songInput)
  .handler(({ context, data }) => deleteSong(context.database, context.actor, data));

export { createSongFn, deleteSongFn, getSongFn, listSongsFn, updateSongFn };
