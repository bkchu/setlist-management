import { createServerFn } from "@tanstack/react-start";
import { getRequestUrl } from "@tanstack/react-start/server";
import { z } from "zod";
import { MAX_CHART_CHORDS_PER_PAGE, MAX_CHART_READINGS_PER_REQUEST } from "@/lib/limits";
import { startChartPageJob } from "@/server/chart-page-job";
import {
  editChartChords,
  failChartReading,
  getChartProgress,
  listChartReadings,
  queueChartPage,
  setChartKey,
  startChartReading,
} from "@/server/services/chart-readings";
import type { ChartChord } from "@/types/chart-reading";
import { idSchema, parseInput } from "./input";
import { authMiddleware } from "./middleware";

const MAX_CHORD_LENGTH = 20;
const MAX_ERASED_BOXES = 2000;

const boxSchema = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const chordSchema = z.string().trim().min(1).max(MAX_CHORD_LENGTH);
const colorSchema = z.string().regex(/^#[0-9a-f]{6}$/i);
const editSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("confirm"), id: idSchema }),
  z.object({ type: z.literal("rename"), id: idSchema, chord: chordSchema }),
  z.object({ type: z.literal("remove"), id: idSchema }),
  z.object({
    type: z.literal("add"),
    page: z.number().int().positive(),
    chord: chordSchema,
    box: boxSchema,
  }),
  z.object({
    type: z.literal("restore"),
    page: z.number().int().positive(),
    // Zod drops a field that is not listed, and undoing an answer would then lose it for good.
    chord: z.object({
      id: idSchema,
      chord: chordSchema,
      box: boxSchema,
      erase: z.array(boxSchema).max(MAX_ERASED_BOXES),
      isSure: z.boolean(),
      printed: chordSchema.optional(),
      isEdited: z.boolean().optional(),
      isLight: z.boolean().optional(),
      patch: z.object({ box: boxSchema, page: colorSchema }).optional(),
      paper: colorSchema,
      ink: colorSchema,
    } satisfies Record<keyof ChartChord, z.ZodType>),
    left: z.object({ chord: chordSchema, isSure: z.boolean() }).optional(),
  }),
]);

const parsePageForm = parseInput(
  z.object({
    songFileId: idSchema,
    runId: idSchema,
    page: z.coerce.number().int().positive(),
    image: z.instanceof(Blob),
  }),
);

/** Starts reading a chart and returns the id its pages are sent under. */
const startChartReadingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        songFileId: idSchema,
        pageCount: z.number().int(),
        isRetry: z.boolean().optional(),
      }),
    ),
  )
  .handler(({ context, data }) => startChartReading(context.database, context.actor, data));

/** Takes in one page and has Claude find its chords in the background, sent as a form because the page image is binary. */
const sendChartPageFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((form: FormData) =>
    parsePageForm(Object.fromEntries(form) as unknown as Parameters<typeof parsePageForm>[0]),
  )
  .handler(async ({ context, data: { image, ...data } }) => {
    const job = await queueChartPage(context.database, context.actor, {
      ...data,
      jpeg: new Uint8Array(await image.arrayBuffer()),
    });

    await startChartPageJob(context.database, job, getRequestUrl().origin);
  });

/** Tells how far the reading of a chart has come. */
const getChartProgressFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ songFileId: idSchema, runId: idSchema })))
  .handler(({ context, data }) => getChartProgress(context.database, context.actor, data));

/** Reports that a chart's pages could not be sent, so it can be tried again. */
const failChartReadingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({ songFileId: idSchema, runId: idSchema })))
  .handler(({ context, data }) => failChartReading(context.database, context.actor, data));

/** Lists the chords found on the given chart files. */
const listChartReadingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(z.object({ songFileIds: z.array(idSchema).max(MAX_CHART_READINGS_PER_REQUEST) })),
  )
  .handler(({ context, data }) => listChartReadings(context.database, context.actor, data));

/** Saves fixes to a chart's chords. */
const editChartChordsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    parseInput(
      z.object({
        songFileId: idSchema,
        edits: z.array(editSchema).min(1).max(MAX_CHART_CHORDS_PER_PAGE),
      }),
    ),
  )
  .handler(({ context, data }) => editChartChords(context.database, context.actor, data));

/** Saves the key a chart is written in. */
const setChartKeyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(parseInput(z.object({
        songFileId: idSchema,
        musicalKey: idSchema,
        isOverruling: z.boolean().optional(),
      })))
  .handler(({ context, data }) => setChartKey(context.database, context.actor, data));

export {
  editChartChordsFn,
  failChartReadingFn,
  getChartProgressFn,
  listChartReadingsFn,
  sendChartPageFn,
  setChartKeyFn,
  startChartReadingFn,
};
