import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { createSongFileUpload, signSongFileUrls } from "@/server/services/song-files";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";

/** Reserves a storage path for a chart and returns the URL to PUT the file to. */
const createSongFileUploadFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({ organizationId: idSchema, fileName: z.string(), contentType: z.string() }),
    ),
  )
  .handler(({ context, data }) => createSongFileUpload(context.database, context.actor, data));

/**
 * Signs download URLs for chart files the signed-in user may read.
 * It is a POST although it only reads, because a GET carries its input in the URL and a setlist's path list can outgrow URL length limits.
 */
const signSongFileUrlsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(z.object({ paths: z.array(z.string()), expiresInSeconds: z.number() })),
  )
  .handler(({ context, data }) => signSongFileUrls(context.database, context.actor, data));

export { createSongFileUploadFn, signSongFileUrlsFn };
