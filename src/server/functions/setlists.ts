import { MAX_NOTES_LENGTH, MAX_TITLE_LENGTH } from "@/lib/limits";
import { MAX_VIDEO_START_SECONDS, YOUTUBE_ID } from "@/lib/song-video";
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  createSetlist,
  deleteSetlist,
  getSetlist,
  listSetlists,
  updateSetlist,
  updateSetlistSong,
} from "@/server/services/setlists";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";
import { sectionOrderSchema } from "./song-schemas";

const setlistInput = parseInput(z.object({ setlistId: idSchema }));

const setlistSongSchema = z.object({
  id: z.string().optional(),
  songId: z.string(),
  order: z.number().optional(),
  key: z.string().nullish(),
  notes: z.string().max(MAX_NOTES_LENGTH).nullish(),
  sectionOrder: sectionOrderSchema.nullish(),
  video: z
    .object({
      youtubeId: z.string().regex(YOUTUBE_ID),
      startSeconds: z.number().int().min(0).max(MAX_VIDEO_START_SECONDS),
    })
    .nullish(),
});

/** Lists an organization's setlists with their songs for one of its members. */
const listSetlistsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ organizationId: idSchema })))
  .handler(({ context, data }) => listSetlists(context.database, context.actor, data));

/** Returns one setlist with its songs in order. */
const getSetlistFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(setlistInput)
  .handler(({ context, data }) => getSetlist(context.database, context.actor, data));

/** Creates an empty setlist in an organization. */
const createSetlistFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(z.object({ organizationId: idSchema, name: z.string().max(MAX_TITLE_LENGTH), date: z.string() })),
  )
  .handler(({ context, data }) => createSetlist(context.database, context.actor, data));

/** Saves a setlist's name, date and full song list. */
const updateSetlistFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        setlistId: idSchema,
        payload: z.object({
          name: z.string().max(MAX_TITLE_LENGTH).optional(),
          date: z.string().optional(),
          songs: z.array(setlistSongSchema).optional(),
          expectedUpdatedAt: z.string().optional(),
        }),
      }),
    ),
  )
  .handler(({ context, data }) => updateSetlist(context.database, context.actor, data));

/** Changes the key, notes, section order or video of one song in a setlist. */
const updateSetlistSongFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        setlistId: idSchema,
        setlistSongId: idSchema,
        changes: setlistSongSchema.pick({
          key: true,
          notes: true,
          sectionOrder: true,
          video: true,
        }),
      }),
    ),
  )
  .handler(({ context, data }) => updateSetlistSong(context.database, context.actor, data));

/** Deletes a setlist and its song entries. */
const deleteSetlistFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(setlistInput)
  .handler(({ context, data }) => deleteSetlist(context.database, context.actor, data));

export {
  createSetlistFn,
  deleteSetlistFn,
  getSetlistFn,
  listSetlistsFn,
  updateSetlistFn,
  updateSetlistSongFn,
};
