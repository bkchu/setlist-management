import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  MAX_INK_FILES_PER_REQUEST,
  MAX_INK_POINTS_PER_STROKE,
  MAX_INK_STROKES_PER_SYNC,
} from "@/lib/limits";
import {
  listChartInk,
  listFilesWithLastingInk,
  listSetInkOnOtherCharts,
  summarizeChartInk,
  syncChartInk,
} from "@/server/services/chart-ink";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";

const songFileIdsSchema = z.array(idSchema).max(MAX_INK_FILES_PER_REQUEST);

const strokeSchema = z.object({
  id: idSchema,
  songFileId: idSchema,
  page: z.number(),
  setlistId: idSchema.optional(),
  tool: z.enum(["pen", "highlighter"]),
  color: z.string(),
  size: z.number(),
  opacity: z.number(),
  hasPressure: z.boolean(),
  drawnAt: z.number().optional(),
  points: z
    .array(z.tuple([z.number(), z.number(), z.number()]))
    .min(1)
    .max(MAX_INK_POINTS_PER_STROKE),
});

/** Lists the ink on the given chart files: the ink that shows every time plus the given setlist's own. */
const listChartInkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(z.object({ songFileIds: songFileIdsSchema, setlistId: idSchema.optional() })),
  )
  .handler(({ context, data }) => listChartInk(context.database, context.actor, data));

/** Saves and deletes strokes by id; sending the same call twice changes nothing. */
const syncChartInkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        puts: z.array(strokeSchema).max(MAX_INK_STROKES_PER_SYNC),
        removes: z.array(idSchema).max(MAX_INK_STROKES_PER_SYNC),
      }),
    ),
  )
  .handler(({ context, data }) => syncChartInk(context.database, context.actor, data));

/** Counts the pen marks on one chart file and the setlists with their own marks on it. */
const summarizeChartInkFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ songFileId: idSchema })))
  .handler(({ context, data }) => summarizeChartInk(context.database, context.actor, data));

/** Returns which of the given chart files carry ink that shows every time. */
const listFilesWithLastingInkFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ songFileIds: songFileIdsSchema })))
  .handler(({ context, data }) => listFilesWithLastingInk(context.database, context.actor, data));

/** Lists the other charts of the given files' songs that carry the setlist's own ink. */
const listSetInkOnOtherChartsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ setlistId: idSchema, songFileIds: songFileIdsSchema })))
  .handler(({ context, data }) => listSetInkOnOtherCharts(context.database, context.actor, data));

export {
  listChartInkFn,
  listFilesWithLastingInkFn,
  listSetInkOnOtherChartsFn,
  summarizeChartInkFn,
  syncChartInkFn,
};
