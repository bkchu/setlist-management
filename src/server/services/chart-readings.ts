import { randomUUID } from "node:crypto";
import { and, count, eq, gt, inArray, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Database, DatabaseOrTransaction, Transaction } from "@/db/client";
import {
  chartReadingCalls,
  chartReadings,
  songFiles,
  songs,
} from "@/db/schema";
import type { ChartPageReading } from "@/db/schema";
import { isChord, isLabelForKey } from "@/lib/chords/chord";
import { toChartLabel } from "@/lib/chords/chart-key";
import { putChordBack } from "@/lib/chords/put-chord-back";
import {
  MAX_CHART_CHORDS_PER_PAGE,
  MAX_CHART_READ_PAGES,
  MAX_CHART_READINGS_PER_REQUEST,
  MAX_CHARTS_READ_AT_ONCE,
  MAX_PAGES_READ_PER_DAY,
  MAX_PAGES_READ_PER_ORGANIZATION_PER_DAY,
} from "@/lib/limits";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import {
  decodePage,
  findPatches,
  isLightPrint,
  sampleChordColors,
  toHex,
  traceHandwriting,
} from "@/server/chart-colors";
import type { Pixels } from "@/server/chart-colors";
import { getChartReader } from "@/server/chart-reader";
import type { PageFindings, PixelBox } from "@/server/chart-reader";
import { getStorage } from "@/server/storage";
import { AVAILABLE_KEYS } from "@/types";
import type {
  ChartBox,
  ChartChord,
  ChartChordEdit,
  ChartReading,
  ChartReadingStatus,
} from "@/types/chart-reading";
import { isUuid, listMemberOrganizationIds, requireRowMembership } from "./access";
import type { Actor } from "./access";
import {
  STALE_READING_MS,
  getReadingStatus,
  readingSummaryColumns,
  toReadingSummary,
} from "./chart-reading-summary";
import { ServiceError } from "./errors";

type ReadingRow = typeof chartReadings.$inferSelect;
type FileRow = { id: string; songId: string; musicalKey: string | null; organizationId: string };
type ChartRun = { songFileId: string; runId: string };
type PageInput = ChartRun & { page: number; jpeg: Uint8Array };
/** A page that is stored and waits to be read; `callId` is its row in the daily limit. */
type ChartPageJob = ChartRun & { page: number; callId: string };
type ChartProgress = { status: ChartReadingStatus; pagesRead: number[] };

const CHART_NOT_FOUND = "Chart not found";
const NOT_READ_YET = "This chart has not been read yet";
const ALREADY_READ = "This chart is already being read, or has been";
const READ_AGAIN = "This chart is already being read again";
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
    throw new ServiceError("invalid", "No more new charts can change key today. Try again tomorrow.");
  }
}

/** Throws `busy` when the organization already has as many charts being read as Claude answers at once; one more would come back as failed for everyone. */
async function requireFreeReader(
  transaction: Transaction,
  organizationId: string,
): Promise<void> {
  // Devices that open one setlist together would all count before any of them had started.
  await transaction.execute(
    sql`select pg_advisory_xact_lock(hashtext(${`chart-readings:${organizationId}`}))`,
  );

  const [reading] = await transaction
    .select({ total: count() })
    .from(chartReadings)
    .innerJoin(songFiles, eq(chartReadings.songFileId, songFiles.id))
    .innerJoin(songs, eq(songFiles.songId, songs.id))
    .where(
      and(
        eq(songs.organizationId, organizationId),
        eq(chartReadings.status, "reading"),
        gt(chartReadings.updatedAt, new Date(Date.now() - STALE_READING_MS)),
      ),
    );

  if (reading.total >= MAX_CHARTS_READ_AT_ONCE) {
    throw new ServiceError("busy", "Other charts are being read. This one is next.");
  }
}

/** Starts reading a chart and returns the id its pages are sent under. A finished reading holds fixes people made, so only one that failed is replaced, and only when a person asks. */
async function startChartReading(
  database: Database,
  actor: Actor,
  input: { songFileId: string; pageCount: number; isRetry?: boolean },
): Promise<{ runId: string }> {
  const file = await requireFile(database, actor, input.songFileId);

  if (!getChartReader()) {
    throw new ServiceError("invalid", "Changing keys isn't set up yet.");
  }

  if (!Number.isInteger(input.pageCount) || input.pageCount < 1) {
    throw new ServiceError("invalid", "A chart needs at least one page");
  }

  if (input.pageCount > MAX_CHART_READ_PAGES) {
    throw new ServiceError("invalid", `Only charts up to ${MAX_CHART_READ_PAGES} pages can change key.`);
  }

  const [current] = await database
    .select()
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, file.id));

  // Every device that opens the song reads ahead, and one that queued behind another would pay for the same chart again.
  if (current && !(input.isRetry && getReadingStatus(current) === "failed")) {
    throw new ServiceError("conflict", ALREADY_READ);
  }

  await requireAllowance(database, file.organizationId, input.pageCount);

  const values = {
    runId: randomUUID(),
    status: "reading" as const,
    musicalKey: null,
    unsureCount: 0,
    pageCount: input.pageCount,
    pages: [],
    startedAt: new Date(),
    updatedAt: new Date(),
  };

  const started = await database.transaction(async (transaction) => {
    if (!input.isRetry) {
      await requireFreeReader(transaction, file.organizationId);
    }

    return current
      ? transaction
          .update(chartReadings)
          .set(values)
          .where(
            and(eq(chartReadings.songFileId, file.id), eq(chartReadings.runId, current.runId)),
          )
          .returning({ runId: chartReadings.runId })
      : transaction
          .insert(chartReadings)
          .values({ songFileId: file.id, ...values })
          .onConflictDoNothing()
          .returning({ runId: chartReadings.runId });
  });

  if (started.length === 0) {
    throw new ServiceError("conflict", ALREADY_READ);
  }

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
  const boxes = findings.chords.map(({ box }) => box);
  const isLight = isLightPrint(pixels, boxes);
  const patches = findPatches(pixels, boxes);
  const chords = findings.chords.flatMap((found, index): ChartChord[] => {
    const box = toChartBox(found.box, pixels);

    if (!box) {
      return [];
    }

    const patch = patches[index];
    const patchBox = patch ? toChartBox(patch.box, pixels) : undefined;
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
        isSure: found.isSure && !found.printed && hasInk && isChord(found.chord),
        ...(found.printed ? { printed: found.printed } : {}),
        paper,
        ink,
        ...(isLight ? { isLight } : {}),
        ...(patchBox && patch ? { patch: { box: patchBox, page: toHex(patch.page) } } : {}),
      },
    ];
  });
  const kind = findings.kind === "chords" && chords.length === 0 ? "no_chords" : findings.kind;

  return {
    page,
    kind,
    // The reader has to name a key for every page, and on a page of only lyrics that one is made up.
    key: kind === "no_chords" ? "" : findings.key,
    chords: kind === "chords" ? chords : [],
  };
}

/** Works out a fully read chart's status from its pages. */
function summarizePages(pages: ChartPageReading[]): Pick<ReadingRow, "status" | "unsureCount"> {
  // One page of notes on a staff cannot be moved, and moving only the other pages would leave the chart in two keys.
  if (pages.some((page) => page.kind === "sheet_music")) {
    return { status: "sheet_music", unsureCount: 0 };
  }

  const chords = pages.flatMap((page) => page.chords);

  if (chords.length === 0) {
    return { status: "no_chords", unsureCount: 0 };
  }

  const unsureCount = chords.filter((chord) => !chord.isSure).length;

  return { status: unsureCount > 0 ? "review" : "ready", unsureCount };
}

/** Finds the key Claude read on a chart's pages, which stays there when a person decides on another one. */
function findReadKey(pages: ChartPageReading[] | null | undefined): string | undefined {
  return pages?.find((page) => page.key)?.key;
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

/** Lists a song's pages that have only lyrics and no key yet. */
async function listLyricsPages(transaction: Transaction, songId: string): Promise<string[]> {
  const pages = await transaction
    .select({ id: songFiles.id })
    .from(songFiles)
    .innerJoin(chartReadings, eq(chartReadings.songFileId, songFiles.id))
    .where(
      and(
        eq(songFiles.songId, songId),
        isNull(songFiles.musicalKey),
        eq(chartReadings.status, "no_chords"),
      ),
    );

  return pages.map(({ id }) => id);
}

/** Files a page with only lyrics beside the song's other charts, when those are all in one key; a page without a key never shows in a setlist. */
async function fileLyricsPage(
  transaction: Transaction,
  songFileId: string,
  songId: string,
): Promise<void> {
  const keyed = await transaction
    .selectDistinct({ musicalKey: songFiles.musicalKey })
    .from(songFiles)
    .where(and(eq(songFiles.songId, songId), isNotNull(songFiles.musicalKey)));

  if (keyed.length === 1) {
    await transaction
      .update(songFiles)
      .set({ musicalKey: keyed[0].musicalKey })
      .where(eq(songFiles.id, songFileId));
  }
}

/** Saves one page and, when it was the last one, works out the chart's key and status. */
async function savePage(database: Database, input: ChartRun, page: ChartPageReading) {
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

    const key = findReadKey(pages);
    const [file] = await transaction
      .select({ musicalKey: songFiles.musicalKey, songId: songFiles.songId })
      .from(songFiles)
      .where(eq(songFiles.id, row.songFileId));
    const summary = summarizePages(pages);
    const label = key ? toChartLabel(key) : null;

    await transaction
      .update(chartReadings)
      .set({
        pages,
        ...summary,
        musicalKey: key ?? null,
        updatedAt: new Date(),
      })
      .where(eq(chartReadings.songFileId, row.songFileId));

    if (file.musicalKey !== null) {
      return;
    }

    if (label) {
      await transaction
        .update(songFiles)
        .set({ musicalKey: label })
        .where(
          inArray(songFiles.id, [
            row.songFileId,
            ...(await listLyricsPages(transaction, file.songId)),
          ]),
        );
    } else if (summary.status === "no_chords") {
      await fileLyricsPage(transaction, row.songFileId, file.songId);
    }
  });
}

/** Marks a try as failed for the server itself, unless it is done or a newer one has started. */
async function failChartRun(database: Database, { songFileId, runId }: ChartRun): Promise<void> {
  await database
    .update(chartReadings)
    .set({ status: "failed", updatedAt: new Date() })
    .where(
      and(
        eq(chartReadings.songFileId, songFileId),
        eq(chartReadings.runId, runId),
        eq(chartReadings.status, "reading"),
      ),
    );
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

  await failChartRun(database, { songFileId: file.id, runId: input.runId });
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

/** Returns where a page waits to be read, outside the folder members can upload to. */
function getPagePath({ runId, page }: Pick<ChartPageJob, "runId" | "page">): string {
  return `chart-pages/${runId}/${page}.jpg`;
}

/** Stores one page of a chart and returns the job that reads it, since reading can take longer than a request may; any member of the chart's organization may. */
async function queueChartPage(
  database: Database,
  actor: Actor,
  input: PageInput,
): Promise<ChartPageJob> {
  const file = await requireFile(database, actor, input.songFileId);
  const reader = getChartReader();
  const [row] = await database
    .select()
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, file.id));

  if (!reader || !row || row.runId !== input.runId || row.status !== "reading") {
    throw new ServiceError("conflict", READ_AGAIN);
  }

  if (!Number.isInteger(input.page) || input.page < 1 || input.page > row.pageCount) {
    throw new ServiceError("invalid", "The chart has no such page");
  }

  parsePage(input.jpeg);
  await requireAllowance(database, file.organizationId, 1);

  const [call] = await database
    .insert(chartReadingCalls)
    .values({ organizationId: file.organizationId, createdBy: actor.userId, model: reader.model })
    .returning({ id: chartReadingCalls.id });
  const job = { songFileId: file.id, runId: input.runId, page: input.page, callId: call.id };

  try {
    await getStorage().put(getPagePath(job), input.jpeg, "image/jpeg");
  } catch (error) {
    await failChartRun(database, job);
    throw error;
  }

  return job;
}

/** Has Claude find the chords on a stored page and saves them; does nothing when the chart is no longer being read under this try. */
async function readQueuedChartPage(database: Database, job: ChartPageJob): Promise<void> {
  const [row] = await database
    .select({ runId: chartReadings.runId, status: chartReadings.status })
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, job.songFileId));
  const path = getPagePath(job);

  try {
    if (row?.runId !== job.runId || row.status !== "reading") {
      return;
    }

    const reader = getChartReader();

    if (!reader) {
      throw new Error("This server has no key for the chart reader");
    }

    const jpeg = await getStorage().read(path);
    const pixels = parsePage(jpeg);
    const { findings, usage } = await reader.findChords({
      width: pixels.width,
      height: pixels.height,
      jpeg,
    });

    await database
      .update(chartReadingCalls)
      .set(usage)
      .where(eq(chartReadingCalls.id, job.callId));
    await savePage(database, job, toPageReading(findings, job.page, pixels));
  } catch (error) {
    await failChartRun(database, job);
    throw error;
  } finally {
    await getStorage()
      .remove([path])
      .catch((error: unknown) => console.error("Could not remove a chart page", error));
  }
}

/** Tells how far a try has come, throwing `conflict` when a newer one took its place; any member of the chart's organization may ask. */
async function getChartProgress(
  database: Database,
  actor: Actor,
  input: ChartRun,
): Promise<ChartProgress> {
  const file = await requireFile(database, actor, input.songFileId);
  const [row] = await database
    .select()
    .from(chartReadings)
    .where(eq(chartReadings.songFileId, file.id));

  if (!row || row.runId !== input.runId) {
    throw new ServiceError("conflict", READ_AGAIN);
  }

  return { status: getReadingStatus(row), pagesRead: row.pages.map(({ page }) => page) };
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
    .select({
      songFileId: chartReadings.songFileId,
      pages: chartReadings.pages,
      summary: readingSummaryColumns,
      label: songFiles.musicalKey,
    })
    .from(chartReadings)
    .innerJoin(songFiles, eq(chartReadings.songFileId, songFiles.id))
    .innerJoin(songs, eq(songFiles.songId, songs.id))
    .where(
      and(
        inArray(chartReadings.songFileId, songFileIds),
        inArray(songs.organizationId, [...organizationIds]),
      ),
    );

  return rows.map(({ songFileId, pages, summary, label }) => ({
    songFileId,
    musicalKey: label ?? undefined,
    ...toReadingSummary(summary),
    pages: pages.map(({ page, chords }) => ({ page, chords })),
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
    ...(nearest?.isLight ? { isLight: true } : {}),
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

  if (edit.type === "restore") {
    if (![edit.chord.box, ...edit.chord.erase].every(isBox)) {
      throw new ServiceError("invalid", "A chord needs a place on a page");
    }

    return pages.map((page) =>
      page.page === edit.page
        ? { ...page, kind: "chords", chords: putChordBack(page.chords, edit) }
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
      .set({ pages, ...summarizePages(pages), updatedAt: new Date() })
      .where(eq(chartReadings.songFileId, row.songFileId));
  });
}

/** Tells whether two keys read from pages can be one song: the same key, or a minor key and the major one that shares its notes. */
function isOneSong(first: string, second: string): boolean {
  return (
    isLabelForKey(toChartLabel(first) ?? first, second) ||
    isLabelForKey(toChartLabel(second) ?? second, first)
  );
}

/** Lists the song's other pages that an answer about one page's key settles too. A page left under the old key would drop out of the song without a word. */
async function listPagesSettledWith(
  transaction: Transaction,
  { id, songId, musicalKey: oldKey }: FileRow,
  readKey: string | null | undefined,
): Promise<string[]> {
  const others = await transaction
    .select({ id: songFiles.id, status: chartReadings.status, pages: chartReadings.pages })
    .from(songFiles)
    .leftJoin(chartReadings, eq(chartReadings.songFileId, songFiles.id))
    .where(
      and(
        eq(songFiles.songId, songId),
        ne(songFiles.id, id),
        oldKey === null ? isNull(songFiles.musicalKey) : eq(songFiles.musicalKey, oldKey),
      ),
    );

  if (oldKey === null) {
    // One that is being read finds its own key.
    return others.filter(({ status }) => status !== "reading").map((page) => page.id);
  }

  // A page whose own chords speak for the old key is the only one that was saved wrong.
  const speaksForOldKey = Boolean(readKey && isLabelForKey(oldKey, readKey));
  const lyrics = others.filter(({ status }) => status === "no_chords");
  const pages = others.filter(({ status }) => status !== "no_chords");
  const settled = pages.filter((page) => {
    const otherKey = findReadKey(page.pages);

    // Without chords of its own a page can't speak for the old key, so it goes with the one it was filed with.
    return (
      !speaksForOldKey &&
      (!otherKey ||
        Boolean(readKey && !isLabelForKey(oldKey, otherKey) && isOneSong(otherKey, readKey)))
    );
  });

  // Lyrics stay with whatever is left under the old key.
  return [...settled, ...(settled.length === pages.length ? lyrics : [])].map((page) => page.id);
}

/** Files a chart under a key; whoever keeps one its chords don't look like has the last word. */
async function saveChartKey(
  transaction: Transaction,
  songFileId: string,
  musicalKey: string,
): Promise<void> {
  const row = await lockReading(transaction, songFileId);

  await transaction
    .update(songFiles)
    .set({ musicalKey, updatedAt: new Date() })
    .where(eq(songFiles.id, songFileId));

  // A reading that was left halfway counts as failed by its age, and a key says nothing about its pages.
  if (!row || row.status === "reading") {
    return;
  }

  const isRead = ["review", "ready", "sheet_music"].includes(row.status);
  const readKey = findReadKey(row.pages);
  const chordKey = readKey && isLabelForKey(musicalKey, readKey) ? readKey : musicalKey;

  await transaction
    .update(chartReadings)
    .set({
      updatedAt: new Date(),
      ...(isRead ? { ...summarizePages(row.pages), musicalKey: chordKey } : {}),
    })
    .where(eq(chartReadings.songFileId, songFileId));
}

/** Saves the key a person says a chart is written in, and answers the same question on the song's other pages; any member of its organization may. Setlists keep the keys their leader picked, and show the chart moved to them. */
async function setChartKey(
  database: Database,
  actor: Actor,
  input: { songFileId: string; musicalKey: string; isOverruling?: boolean },
): Promise<void> {
  const file = await requireFile(database, actor, input.songFileId);

  if (!AVAILABLE_KEYS.some((key) => key === input.musicalKey)) {
    throw new ServiceError("invalid", "Pick one of the keys on the list");
  }

  await database.transaction(async (transaction) => {
    const row = await lockReading(transaction, file.id);
    const readKey = findReadKey(row?.pages);

    // The chart may have been read while its key was being picked, and then nobody has seen the doubt yet.
    if (!input.isOverruling && readKey && !isLabelForKey(input.musicalKey, readKey)) {
      throw new ServiceError("conflict", `The chords look like ${readKey}`);
    }

    const others = await listPagesSettledWith(transaction, file, readKey);

    for (const songFileId of [file.id, ...others]) {
      await saveChartKey(transaction, songFileId, input.musicalKey);
    }
  });
}

export {
  editChartChords,
  failChartReading,
  failChartRun,
  getChartProgress,
  listChartReadings,
  queueChartPage,
  readQueuedChartPage,
  setChartKey,
  startChartReading,
};
export type { ChartPageJob };
