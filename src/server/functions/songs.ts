import { MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from "@/lib/limits";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createSong, deleteSong, getSong, listSongs, updateSong } from "@/server/services/songs";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";
import { sectionOrderSchema, songFilePartsSchema, songFileSchema, songVideoChangeSchema } from "./song-schemas";

const songInput = parseInput(z.object({ songId: idSchema }));

const retiredFileList = z.undefined({
  invalid_type_error: "This page is out of date. Reload it and try again.",
});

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
        title: z.string().max(MAX_TITLE_LENGTH),
        artist: z.string().max(MAX_TITLE_LENGTH).optional(),
        notes: z.string().max(MAX_NOTES_LENGTH).optional(),
        defaultSectionOrder: sectionOrderSchema.optional(),
        ...songFilePartsSchema,
      }),
    ),
  )
  .handler(({ context, data }) => createSong(context.database, context.actor, data));

/** Changes a song's fields and adds or removes single chart files. */
const updateSongFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        songId: idSchema,
        patch: z.object({
          title: z.string().max(MAX_TITLE_LENGTH).optional(),
          artist: z.string().max(MAX_TITLE_LENGTH).optional(),
          notes: z.string().max(MAX_NOTES_LENGTH).optional(),
          defaultSectionOrder: sectionOrderSchema.optional(),
          addFiles: z
            .array(z.object({ musicalKey: z.string().nullish(), file: songFileSchema }))
            .optional(),
          removeFilePaths: z.array(z.string()).optional(),
          videoChange: songVideoChangeSchema.optional(),
          // A page opened before file lists were split into adds and removes still sends these. Dropping them quietly would report a lost upload as saved.
          files: retiredFileList,
          keyedFiles: retiredFileList,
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
