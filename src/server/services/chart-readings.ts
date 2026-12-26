import { randomUUID } from "node:crypto";
import { and, count, eq, gt, inArray, sql } from "drizzle-orm";
import type { Database, DatabaseOrTransaction, Transaction } from "@/db/client";
import {
  chartReadingCalls,
  chartReadings,
  setlistSongs,
  setlists,
  songFiles,
  songs,
} from "@/db/schema";
import type { ChartPageReading } from "@/db/schema";
import { isChord, isLabelForKey } from "@/lib/chords/chord";
import { toChartLabel } from "@/lib/chords/chart-key";
import {
  MAX_CHART_CHORDS_PER_PAGE,
  MAX_CHART_READ_PAGES,
  MAX_CHART_READINGS_PER_REQUEST,
  MAX_PAGES_READ_PER_DAY,
  MAX_PAGES_READ_PER_ORGANIZATION_PER_DAY,
} from "@/lib/limits";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { decodePage, sampleChordColors, traceHandwriting } from "@/server/chart-colors";
import type { Pixels } from "@/server/chart-colors";
import { getChartReader } from "@/server/chart-reader";
import type { PageFindings, PixelBox } from "@/server/chart-reader";
import { AVAILABLE_KEYS } from "@/types";
import type { ChartBox, ChartChord, ChartChordEdit, ChartReading } from "@/types/chart-reading";
import { isUuid, listMemberOrganizationIds, requireRowMembership } from "./access";
import type { Actor } from "./access";
import { toReadingSummary } from "./chart-reading-summary";
import { ServiceError } from "./errors";

type ReadingRow = typeof chartReadings.$inferSelect;
type FileRow = { id: string; songId: string; musicalKey: string | null; organizationId: string };
type PageInput = { songFileId: string; runId: string; page: number; jpeg: Uint8Array };

const CHART_NOT_FOUND = "Chart not found";
const NOT_READ_YET = "This chart has not been read yet";
const DAY_MS = 24 * 60 * 60 * 1000;
// Past this size the model shrinks the image first, and every box it returns would be off.
const MAX_IMAGE_EDGE = 2576;

/** Loads a chart file with its organization, throwing `not_found` when it is gone or the actor is not a member. */
async function requireFile(
  database: DatabaseOrTransaction,
  actor: Actor,
  songFileId: string,
): Promise<FileRow> {
  const [row] = isUuid(songFileId)
    ? await database
        .select({
          id: songFiles.id,
          songId: songFiles.songId,
          musicalKey: songFiles.musicalKey,
          organizationId: songs.organizationId,
        })
        .from(songFiles)
        .innerJoin(songs, eq(songFiles.songId, songs.id))
        .where(eq(songFiles.id, songFileId))
    : [];

  await requireRowMembership(database, actor, row?.organizationId, CHART_NOT_FOUND);

  return row;
}

/** Throws when reading more pages would pass the daily limit of the organization or of the whole app; anyone can sign up, and every page costs money. */
async function requireAllowance(
  database: DatabaseOrTransaction,
  organizationId: string,
  pageCount: number,
): Promise<void> {
  const [used] = await database
    .select({
      total: count(),
      organization: sql<number>`count(*) filter (where ${chartReadingCalls.organizationId} = ${organizationId})`.mapWith(
        Number,
      ),
    })
    .from(chartReadingCalls)
    .where(gt(chartReadingCalls.createdAt, new Date(Date.now() - DAY_MS)));

  if (
    used.organization + pageCount > MAX_PAGES_READ_PER_ORGANIZATION_PER_DAY ||
    used.total + pageCount > MAX_PAGES_READ_PER_DAY
  ) {
    throw new ServiceError("invalid", "That's all the charts we can read today. Try again tomorrow.");
  }
}

/** Starts reading a chart and returns the id its pages are sent under; an earlier reading, with any fixes people made, is replaced. */
async function startChartReading(
  database: Database,
  actor: Actor,
  input: { songFileId: string; pageCount: number },
): Promise<{ runId: string }> {
  const file = await requireFile(database, actor, input.songFileId);

  if (!getChartReader()) {
    throw new ServiceError("invalid", "Reading chords isn't set up on this server yet");
  }

  if (!Number.isInteger(input.pageCount) || input.pageCount < 1) {
    throw new ServiceError("invalid", "A chart needs at least one page");
  }

  if (input.pageCount > MAX_CHART_READ_PAGES) {
    throw new ServiceError("invalid", `Only charts up to ${MAX_CHART_READ_PAGES} pages can be read`);
  }

  await requireAllowance(database, file.organizationId, input.pageCount);

  const values = {
    runId: randomUUID(),
    status: "reading" as const,
    musicalKey: null,
    unsureCount: 0,
    needsKeyCheck: false,
    pageCount: input.pageCount,
    pages: [],
    startedAt: new Date(),
    updatedAt: new Date(),
  };

  await database
    .insert(chartReadings)
    .values({ songFileId: file.id, ...values })
    .onConflictDoUpdate({ target: chartReadings.songFileId, set: values });

  return { runId: values.runId };
}

/** Rounds a pixel length to page units, where the page is 1000 wide. */
function toUnits(pixels: number, pageWidth: number): number {
  return Math.round((pixels / pageWidth) * PAGE_UNITS * 10) / 10;
}

/** Turns the model's pixel box into page units, or returns undefined when it has no area on the page. */
function toChartBox([left, top, right, bottom]: PixelBox, pixels: Pixels): ChartBox | undefined {
  const onPage: PixelBox = [
    Math.max(0, left),
    Math.max(0, top),
    Math.min(pixels.width, right),
    Math.min(pixels.height, bottom),
  ];

  if (onPage[2] - onPage[0] < 1 || onPage[3] - onPage[1] < 1) {
    return undefined;
  }

  return onPage.map((edge) => toUnits(edge, pixels.width)) as ChartBox;
}

/** Turns what the model found on one page into what is stored. */
function toPageReading(findings: PageFindings, page: number, pixels: Pixels): ChartPageReading {
  const chords = findings.chords.flatMap((found, index): ChartChord[] => {
    const box = toChartBox(found.box, pixels);

    if (!box) {
      return [];
    }

    const { paper, ink, hasInk } = sampleChordColors(pixels, found.box);

    return [
      {
        id: `${page}-${index}`,
        chord: found.chord,
        box,
        erase: found.erase
          .flatMap((erased) => traceHandwriting(pixels, erased))
          .map((erased) => toChartBox(erased, pixels))
          .filter((erased) => erased !== undefined),
        // A name the app cannot move, such as "H7", or a box on blank paper needs a person whatever the model thinks.
        isSure: found.isSure && hasInk && isChord(found.chord),
        paper,
        ink,
      },
    ];
  });
  const kind = findings.kind === "chords" && chords.length === 0 ? "no_chords" : findings.kind;

  return { page, kind, key: findings.key, chords: kind === "chords" ? chords : [] };
}

/** Works out a fully read chart's status from its pages and whether its key still has to be checked. */
function summarizePages(
  pages: ChartPageReading[],
  needsKeyCheck: boolean,
): Pick<ReadingRow, "status" | "unsureCount"> {
  // One page of notes on a staff cannot be moved, and moving only the other pages would leave the chart in two keys.
  if (pages.some((page) => page.kind === "sheet_music")) {
    return { status: "sheet_music", unsureCount: 0 };
  }

  const chords = pages.flatMap((page) => page.chords);

  if (chords.length === 0) {
    return { status: "no_chords", unsureCount: 0 };
  }

  const unsureCount = chords.filter((chord) => !chord.isSure).length;

  return { status: unsureCount > 0 || needsKeyCheck ? "review" : "ready", unsureCount };
}

/** Locks a chart's reading until the transaction ends, so two pages or two fixes at once do not overwrite each other. */
async function lockReading(
  transaction: Transaction,
  songFileId: string,
): Promise<ReadingRow | undefined> {
  const [row] = await transaction
    .select()
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, songFileId))
    .for("update");

  return row;
}

/** Saves one page and, when it was the last one, works out the chart's key and status. */
async function savePage(database: Database, input: PageInput, page: ChartPageReading) {
  await database.transaction(async (transaction) => {
    const row = await lockReading(transaction, input.songFileId);

    if (!row || row.runId !== input.runId || row.status !== "reading") {
      return;
    }

    const pages = [...row.pages.filter((saved) => saved.page !== page.page), page].sort(
      (first, second) => first.page - second.page,
    );

    if (pages.length < row.pageCount) {
      await transaction
        .update(chartReadings)
        .set({ pages, updatedAt: new Date() })
        .where(eq(chartReadings.songFileId, row.songFileId));
      return;
    }

    const key = pages.find((saved) => saved.kind === "chords")?.key;
    const [file] = await transaction
      .select({ musicalKey: songFiles.musicalKey })
      .from(songFiles)
      .where(eq(songFiles.id, row.songFileId));
    const needsKeyCheck = Boolean(
      key && file.musicalKey && !isLabelForKey(file.musicalKey, key),
    );
    const summary = summarizePages(pages, needsKeyCheck);
    const hasChords = summary.status === "ready" || summary.status === "review";

    await transaction
      .update(chartReadings)
      .set({
        pages,
        ...summary,
        musicalKey: hasChords ? key : null,
        needsKeyCheck: hasChords && needsKeyCheck,
        updatedAt: new Date(),
      })
      .where(eq(chartReadings.songFileId, row.songFileId));

    if (hasChords && key && file.musicalKey === null) {
      await transaction
        .update(songFiles)
        .set({ musicalKey: toChartLabel(key) })
        .where(eq(songFiles.id, row.songFileId));
    }
  });
}

/** Marks a chart's reading as failed so it can be tried again, unless a newer try has started. */
async function failChartReading(
  database: Database,
  actor: Actor,
  input: { songFileId: string; runId: string },
): Promise<void> {
  const file = await requireFile(database, actor, input.songFileId);

  if (!isUuid(input.runId)) {
    return;
  }

  await database
    .update(chartReadings)
    .set({ status: "failed", updatedAt: new Date() })
    .where(
      and(
        eq(chartReadings.songFileId, file.id),
        eq(chartReadings.runId, input.runId),
        eq(chartReadings.status, "reading"),
      ),
    );
}

/** Decodes a sent page, throwing `invalid` when it is not a JPEG or is larger than the model takes unchanged. */
function parsePage(jpeg: Uint8Array): Pixels {
  let pixels: Pixels;

  try {
    pixels = decodePage(jpeg);
  } catch {
    throw new ServiceError("invalid", "The page must be a JPEG image");
  }

  if (Math.max(pixels.width, pixels.height) > MAX_IMAGE_EDGE) {
    throw new ServiceError("invalid", `A page can be at most ${MAX_IMAGE_EDGE} pixels long`);
  }

  return pixels;
}

/** Has Claude find the chords on one page of a chart and saves them; any member of the chart's organization may. */
async function readChartPage(database: Database, actor: Actor, input: PageInput): Promise<void> {
  const file = await requireFile(database, actor, input.songFileId);
  const reader = getChartReader();
  const [row] = await database
    .select()
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, file.id));

  if (!reader || !row || row.runId !== input.runId || row.status !== "reading") {
    throw new ServiceError("conflict", "This chart is already being read again");
  }

  if (!Number.isInteger(input.page) || input.page < 1 || input.page > row.pageCount) {
    throw new ServiceError("invalid", "The chart has no such page");
  }

  const pixels = parsePage(input.jpeg);

  await requireAllowance(database, file.organizationId, 1);

  const [call] = await database
    .insert(chartReadingCalls)
    .values({ organizationId: file.organizationId, createdBy: actor.userId, model: reader.model })
    .returning({ id: chartReadingCalls.id });

  try {
    const { findings, usage } = await reader.findChords({
      width: pixels.width,
      height: pixels.height,
      jpeg: input.jpeg,
    });

    await database
      .update(chartReadingCalls)
      .set(usage)
      .where(eq(chartReadingCalls.id, call.id));
    await savePage(database, input, toPageReading(findings, input.page, pixels));
  } catch (error) {
    await failChartReading(database, actor, input);
    throw error;
  }
}

/** Lists the readings of the given chart files with every chord, leaving out files the actor cannot see and files never read. */
async function listChartReadings(
  database: Database,
  actor: Actor,
  input: { songFileIds: string[] },
): Promise<ChartReading[]> {
  const songFileIds = [...new Set(input.songFileIds)];

  if (songFileIds.length > MAX_CHART_READINGS_PER_REQUEST || !songFileIds.every(isUuid)) {
    throw new ServiceError(
      "invalid",
      `songFileIds must be a list of at most ${MAX_CHART_READINGS_PER_REQUEST} ids`,
    );
  }

  const organizationIds = await listMemberOrganizationIds(database, actor);

  if (songFileIds.length === 0 || organizationIds.size === 0) {
    return [];
  }

  const rows = await database
    .select({ reading: chartReadings, label: songFiles.musicalKey })
    .from(chartReadings)
    .innerJoin(songFiles, eq(chartReadings.songFileId, songFiles.id))
    .innerJoin(songs, eq(songFiles.songId, songs.id))
    .where(
      and(
        inArray(chartReadings.songFileId, songFileIds),
        inArray(songs.organizationId, [...organizationIds]),
      ),
    );

  return rows.map(({ reading, label }) => ({
    songFileId: reading.songFileId,
    musicalKey: label ?? undefined,
    ...toReadingSummary(reading),
    pages: reading.pages.map(({ page, chords }) => ({ page, chords })),
  }));
}

/** Tells whether a box is four numbers with some area. */
function isBox(box: unknown): box is ChartBox {
  return (
    Array.isArray(box) &&
    box.length === 4 &&
    box.every((edge) => typeof edge === "number" && Number.isFinite(edge)) &&
    box[2] > box[0] &&
    box[3] > box[1]
  );
}

/** Makes the chord a person placed, borrowing the page's colors from the chord nearest to it. */
function createChord(
  { chord, box }: Extract<ChartChordEdit, { type: "add" }>,
  neighbors: ChartChord[],
): ChartChord {
  const getGap = (other: ChartChord) =>
    Math.abs(other.box[0] - box[0]) + Math.abs(other.box[1] - box[1]);
  const [nearest] = [...neighbors].sort((first, second) => getGap(first) - getGap(second));

  return {
    id: randomUUID(),
    chord,
    box,
    erase: [],
    isSure: true,
    isEdited: true,
    paper: nearest?.paper ?? "#ffffff",
    ink: nearest?.ink ?? "#000000",
  };
}

/** Applies one fix to a chart's pages; a fix for a chord someone else already removed changes nothing. */
function applyEdit(pages: ChartPageReading[], edit: ChartChordEdit): ChartPageReading[] {
  if ((edit.type === "rename" || edit.type === "add") && !isChord(edit.chord)) {
    throw new ServiceError("invalid", `"${edit.chord}" isn't a chord name`);
  }

  if (edit.type === "add") {
    if (!isBox(edit.box) || !pages.some((page) => page.page === edit.page)) {
      throw new ServiceError("invalid", "A new chord needs a place on a page");
    }

    return pages.map((page) =>
      page.page === edit.page
        ? { ...page, kind: "chords", chords: [...page.chords, createChord(edit, page.chords)] }
        : page,
    );
  }

  return pages.map((page) => ({
    ...page,
    chords: page.chords.flatMap((chord) => {
      if (chord.id !== edit.id) {
        return [chord];
      }

      if (edit.type === "remove") {
        return [];
      }

      return edit.type === "confirm"
        ? [{ ...chord, isSure: isChord(chord.chord) }]
        : [{ ...chord, chord: edit.chord.trim(), isSure: true, isEdited: true }];
    }),
  }));
}

/** Saves fixes a person made to a chart's chords; they show in every key, and any member of its organization may make them. */
async function editChartChords(
  database: Database,
  actor: Actor,
  input: { songFileId: string; edits: ChartChordEdit[] },
): Promise<void> {
  const file = await requireFile(database, actor, input.songFileId);

  await database.transaction(async (transaction) => {
    const row = await lockReading(transaction, file.id);

    if (!row || !["ready", "review", "no_chords"].includes(row.status)) {
      throw new ServiceError("conflict", NOT_READ_YET);
    }

    const pages = input.edits.reduce(applyEdit, row.pages);

    if (pages.some((page) => page.chords.length > MAX_CHART_CHORDS_PER_PAGE)) {
      throw new ServiceError("invalid", "That's more chords than fit on a page");
    }

    await transaction
      .update(chartReadings)
      .set({ pages, ...summarizePages(pages, row.needsKeyCheck), updatedAt: new Date() })
      .where(eq(chartReadings.songFileId, row.songFileId));
  });
}

/** Moves a song's setlist entries from one key name to another and marks those setlists as changed. */
async function renameSetlistKeys(
  transaction: Transaction,
  songId: string,
  { from, to }: { from: string; to: string },
): Promise<void> {
  const renamed = await transaction
    .update(setlistSongs)
    .set({ musicalKey: to })
    .where(and(eq(setlistSongs.songId, songId), eq(setlistSongs.musicalKey, from)))
    .returning({ setlistId: setlistSongs.setlistId });

  if (renamed.length > 0) {
    await transaction
      .update(setlists)
      .set({ updatedAt: sql`greatest(now(), ${setlists.updatedAt} + interval '1 millisecond')` })
      .where(inArray(setlists.id, [...new Set(renamed.map((entry) => entry.setlistId))]));
  }
}

/**
 * Saves the key a person says a chart is written in; any member of its organization may.
 * When the chart had been filed under the wrong key, setlists that used the wrong name follow it, so nobody's chart changes.
 */
async function setChartKey(
  database: Database,
  actor: Actor,
  input: { songFileId: string; musicalKey: string },
): Promise<void> {
  const file = await requireFile(database, actor, input.songFileId);

  if (!AVAILABLE_KEYS.some((key) => key === input.musicalKey)) {
    throw new ServiceError("invalid", "Pick one of the keys on the list");
  }

  await database.transaction(async (transaction) => {
    const row = await lockReading(transaction, file.id);

    await transaction
      .update(songFiles)
      .set({ musicalKey: input.musicalKey, updatedAt: new Date() })
      .where(eq(songFiles.id, file.id));

    if (!row) {
      return;
    }

    if (row.needsKeyCheck && file.musicalKey && file.musicalKey !== input.musicalKey) {
      const [stillFiled] = await transaction
        .select({ total: count() })
        .from(songFiles)
        .where(and(eq(songFiles.songId, file.songId), eq(songFiles.musicalKey, file.musicalKey)));

      if (stillFiled.total === 0) {
        await renameSetlistKeys(transaction, file.songId, {
          from: file.musicalKey,
          to: input.musicalKey,
        });
      }
    }

    const isRead = row.status === "review" || row.status === "ready";

    await transaction
      .update(chartReadings)
      .set({
        needsKeyCheck: false,
        updatedAt: new Date(),
        ...(isRead ? summarizePages(row.pages, false) : {}),
      })
      .where(eq(chartReadings.songFileId, file.id));
  });
}

export {
  editChartChords,
  failChartReading,
  listChartReadings,
  readChartPage,
  setChartKey,
  startChartReading,
};
