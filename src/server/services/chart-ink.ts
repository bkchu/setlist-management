import {
  and,
  asc,
  count,
  countDistinct,
  eq,
  inArray,
  isNull,
  notInArray,
  or,
  sql,
} from "drizzle-orm";
import type { ChartInkStroke } from "@/components/charts/ink/ink-types";
import type { Database, DatabaseOrTransaction } from "@/db/client";
import { chartInkStrokes, setlists, songFiles, songs } from "@/db/schema";
import {
  MAX_INK_FILES_PER_REQUEST,
  MAX_INK_POINTS_PER_STROKE,
  MAX_INK_STROKES_PER_SYNC,
} from "@/lib/limits";
import { isUuid, listMemberOrganizationIds, requireRowMembership } from "./access";
import type { Actor } from "./access";
import { ServiceError } from "./errors";

type StrokeRow = typeof chartInkStrokes.$inferSelect;
type StrokeValues = typeof chartInkStrokes.$inferInsert;
type FileOwner = { organizationId: string; songId: string };
type SyncChartInkInput = { puts: ChartInkStroke[]; removes: string[] };
type SyncChartInkResult = { skippedStrokeIds: string[] };
type ChartInkSummary = { strokeCount: number; setlistCount: number };
type SetInkChart = { songFileId: string; songId: string; musicalKey: string | null };

const CHART_NOT_FOUND = "Chart not found";
const SETLIST_NOT_FOUND = "Setlist not found";
const INK_TOOLS = ["pen", "highlighter"];
const COLOR_PATTERN = /^#[0-9a-fA-F]{6}$/;
const MAX_SIZE = 200;
const MAX_PAGE = 10_000;

/** Maps a stored stroke row to the stroke a client draws. */
function toStroke(row: StrokeRow): ChartInkStroke {
  return {
    id: row.id,
    songFileId: row.songFileId,
    page: row.page,
    setlistId: row.setlistId ?? undefined,
    tool: row.tool,
    color: row.color,
    size: row.size,
    opacity: row.opacity,
    hasPressure: row.hasPressure,
    points: row.points,
    drawnAt: row.createdAt.getTime(),
  };
}

/** Returns the list as distinct uuids, throwing `invalid` when it is not a list of uuids or is longer than allowed. */
function parseIds(value: unknown, label: string, maxLength: number): string[] {
  if (!Array.isArray(value) || value.length > maxLength || !value.every(isUuid)) {
    throw new ServiceError("invalid", `${label} must be a list of at most ${maxLength} ids`);
  }

  return [...new Set(value)];
}

/** Tells whether a value is a finite number above one bound and no greater than the other. */
function isInRange(value: unknown, above: number, upTo: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > above && value <= upTo;
}

/** Tells whether a value is one point: x, y and pressure as finite numbers. */
function isPoint(value: unknown): boolean {
  return (
    Array.isArray(value) &&
    value.length === 3 &&
    value.every((part) => typeof part === "number" && Number.isFinite(part))
  );
}

/** Names the first thing wrong with a stroke sent by a client, or returns undefined when it can be stored. */
function findStrokeProblem(stroke: ChartInkStroke): string | undefined {
  const checks: Array<[isValid: boolean, problem: string]> = [
    [isUuid(stroke?.id) && isUuid(stroke.songFileId), "needs a uuid id and song file id"],
    [
      stroke?.setlistId === undefined || isUuid(stroke.setlistId),
      "has a setlist id that is not a uuid",
    ],
    [Number.isInteger(stroke?.page) && isInRange(stroke.page, 0, MAX_PAGE), "needs a page number"],
    [INK_TOOLS.includes(stroke?.tool), "needs the tool pen or highlighter"],
    [
      typeof stroke?.color === "string" && COLOR_PATTERN.test(stroke.color),
      "needs a color such as #1d4ed8",
    ],
    [isInRange(stroke?.size, 0, MAX_SIZE), `needs a size up to ${MAX_SIZE}`],
    [isInRange(stroke?.opacity, 0, 1), "needs an opacity up to 1"],
    [typeof stroke?.hasPressure === "boolean", "needs hasPressure"],
    [
      stroke?.drawnAt === undefined || isInRange(stroke.drawnAt, 0, Number.MAX_SAFE_INTEGER),
      "has a drawn time that is not a timestamp",
    ],
    [
      Array.isArray(stroke?.points) &&
        stroke.points.length > 0 &&
        stroke.points.length <= MAX_INK_POINTS_PER_STROKE &&
        stroke.points.every(isPoint),
      `needs 1 to ${MAX_INK_POINTS_PER_STROKE} points of three finite numbers`,
    ],
  ];

  return checks.find(([isValid]) => !isValid)?.[1];
}

/** Checks everything about a sync call that can be judged without the database and returns its removes as distinct ids. */
function parseSync(input: SyncChartInkInput): string[] {
  if (!Array.isArray(input?.puts) || !Array.isArray(input.removes)) {
    throw new ServiceError("invalid", "puts and removes must be lists");
  }

  if (input.puts.length + input.removes.length > MAX_INK_STROKES_PER_SYNC) {
    throw new ServiceError(
      "invalid",
      `At most ${MAX_INK_STROKES_PER_SYNC} strokes fit in one sync`,
    );
  }

  const problem = input.puts.map(findStrokeProblem).find(Boolean);

  if (problem) {
    throw new ServiceError("invalid", `A stroke ${problem}`);
  }

  const removes = parseIds(input.removes, "removes", MAX_INK_STROKES_PER_SYNC);
  const ids = [...input.puts.map((stroke) => stroke.id), ...removes];

  if (new Set(ids).size !== ids.length) {
    throw new ServiceError("invalid", "A stroke is listed more than once");
  }

  return removes;
}

/** Finds the song and organization behind each file, leaving out files that no longer exist and throwing `forbidden` when the actor is not a member of one's organization. */
async function requireFileOwners(
  database: DatabaseOrTransaction,
  memberOrganizationIds: Set<string>,
  songFileIds: string[],
): Promise<Map<string, FileOwner>> {
  const rows =
    songFileIds.length === 0
      ? []
      : await database
          .select({
            id: songFiles.id,
            songId: songFiles.songId,
            organizationId: songs.organizationId,
          })
          .from(songFiles)
          .innerJoin(songs, eq(songFiles.songId, songs.id))
          .where(inArray(songFiles.id, songFileIds));

  if (rows.some((row) => !memberOrganizationIds.has(row.organizationId))) {
    throw new ServiceError("forbidden", "You are not a member of this organization");
  }

  return new Map(rows.map((row) => [row.id, row]));
}

/** Requires a setlist the actor can read that sits in the same organization as every given file. */
async function requireSetlistForFiles(
  database: Database,
  actor: Actor,
  setlistId: string,
  owners: Map<string, FileOwner>,
): Promise<void> {
  const [row] = isUuid(setlistId)
    ? await database.select().from(setlists).where(eq(setlists.id, setlistId))
    : [];

  await requireRowMembership(database, actor, row?.organizationId, SETLIST_NOT_FOUND);

  if ([...owners.values()].some((owner) => owner.organizationId !== row.organizationId)) {
    throw new ServiceError("invalid", "The setlist belongs to another organization");
  }
}

/** Lists the ink on the given chart files that shows every time, plus the given setlist's own ink; a member of the files' organization may read it. */
async function listChartInk(
  database: Database,
  actor: Actor,
  input: { songFileIds: string[]; setlistId?: string },
): Promise<ChartInkStroke[]> {
  const songFileIds = parseIds(input.songFileIds, "songFileIds", MAX_INK_FILES_PER_REQUEST);
  const memberOrganizationIds = await listMemberOrganizationIds(database, actor);
  const owners = await requireFileOwners(database, memberOrganizationIds, songFileIds);

  if (input.setlistId !== undefined) {
    await requireSetlistForFiles(database, actor, input.setlistId, owners);
  }

  if (owners.size === 0) {
    return [];
  }

  const rows = await database
    .select()
    .from(chartInkStrokes)
    .where(
      and(
        inArray(chartInkStrokes.songFileId, [...owners.keys()]),
        input.setlistId === undefined
          ? isNull(chartInkStrokes.setlistId)
          : or(isNull(chartInkStrokes.setlistId), eq(chartInkStrokes.setlistId, input.setlistId)),
      ),
    )
    .orderBy(asc(chartInkStrokes.createdAt), asc(chartInkStrokes.id));

  return rows.map(toStroke);
}

/**
 * Upserts and deletes strokes by id in one transaction, so sending the same call again changes nothing.
 * A put whose chart file or setlist is gone, or whose id belongs to another organization, is skipped and named in the result.
 */
async function syncChartInk(
  database: Database,
  actor: Actor,
  input: SyncChartInkInput,
): Promise<SyncChartInkResult> {
  const removes = parseSync(input);
  const memberOrganizationIds = await listMemberOrganizationIds(database, actor);

  return database.transaction(async (transaction) => {
    const owners = await requireFileOwners(transaction, memberOrganizationIds, [
      ...new Set(input.puts.map((stroke) => stroke.songFileId)),
    ]);
    const setlistIds = [...new Set(input.puts.flatMap((stroke) => stroke.setlistId ?? []))];
    const setlistRows =
      setlistIds.length === 0
        ? []
        : await transaction
            .select({ id: setlists.id, organizationId: setlists.organizationId })
            .from(setlists)
            .where(inArray(setlists.id, setlistIds));
    const organizationBySetlist = new Map(setlistRows.map((row) => [row.id, row.organizationId]));
    const values: StrokeValues[] = [];
    const now = Date.now();

    for (const [index, stroke] of input.puts.entries()) {
      const organizationId = owners.get(stroke.songFileId)?.organizationId;
      const setlistOrganizationId = stroke.setlistId
        ? organizationBySetlist.get(stroke.setlistId)
        : organizationId;

      if (organizationId && setlistOrganizationId && setlistOrganizationId !== organizationId) {
        throw new ServiceError("invalid", "The setlist belongs to another organization");
      }

      if (organizationId && setlistOrganizationId) {
        values.push({
          ...stroke,
          setlistId: stroke.setlistId ?? null,
          organizationId,
          createdBy: actor.userId,
          // One transaction gives every row the same default time, which would shuffle a batch's stacking order.
          createdAt: new Date(Math.min(stroke.drawnAt ?? now + index, now + index)),
        });
      }
    }

    const stored =
      values.length === 0
        ? []
        : await transaction
            .insert(chartInkStrokes)
            .values(values)
            .onConflictDoUpdate({
              target: chartInkStrokes.id,
              set: {
                songFileId: sql`excluded.song_file_id`,
                page: sql`excluded.page`,
                setlistId: sql`excluded.setlist_id`,
                tool: sql`excluded.tool`,
                color: sql`excluded.color`,
                size: sql`excluded.size`,
                opacity: sql`excluded.opacity`,
                hasPressure: sql`excluded.has_pressure`,
                points: sql`excluded.points`,
              },
              setWhere: sql`${chartInkStrokes.organizationId} = excluded.organization_id`,
            })
            .returning({ id: chartInkStrokes.id });
    const storedIds = new Set(stored.map((row) => row.id));

    if (removes.length > 0 && memberOrganizationIds.size > 0) {
      await transaction
        .delete(chartInkStrokes)
        .where(
          and(
            inArray(chartInkStrokes.id, removes),
            inArray(chartInkStrokes.organizationId, [...memberOrganizationIds]),
          ),
        );
    }

    return {
      skippedStrokeIds: input.puts
        .map((stroke) => stroke.id)
        .filter((strokeId) => !storedIds.has(strokeId)),
    };
  });
}

/** Counts the pen marks on one chart file and the setlists that have their own marks on it; any member of its organization may and everyone else gets `not_found`. */
async function summarizeChartInk(
  database: Database,
  actor: Actor,
  input: { songFileId: string },
): Promise<ChartInkSummary> {
  const [file] = isUuid(input.songFileId)
    ? await database
        .select({ organizationId: songs.organizationId })
        .from(songFiles)
        .innerJoin(songs, eq(songFiles.songId, songs.id))
        .where(eq(songFiles.id, input.songFileId))
    : [];

  await requireRowMembership(database, actor, file?.organizationId, CHART_NOT_FOUND);

  const [summary] = await database
    .select({ strokeCount: count(), setlistCount: countDistinct(chartInkStrokes.setlistId) })
    .from(chartInkStrokes)
    .where(eq(chartInkStrokes.songFileId, input.songFileId));

  return summary;
}

/** Returns which of the given chart files carry ink that shows every time; a member of the files' organization may ask. */
async function listFilesWithLastingInk(
  database: Database,
  actor: Actor,
  input: { songFileIds: string[] },
): Promise<string[]> {
  const songFileIds = parseIds(input.songFileIds, "songFileIds", MAX_INK_FILES_PER_REQUEST);
  const memberOrganizationIds = await listMemberOrganizationIds(database, actor);
  const owners = await requireFileOwners(database, memberOrganizationIds, songFileIds);

  if (owners.size === 0) {
    return [];
  }

  const rows = await database
    .selectDistinct({ songFileId: chartInkStrokes.songFileId })
    .from(chartInkStrokes)
    .where(
      and(inArray(chartInkStrokes.songFileId, [...owners.keys()]), isNull(chartInkStrokes.setlistId)),
    );

  return rows.map((row) => row.songFileId).sort();
}

/** Lists the other chart files of the given files' songs that carry the setlist's own ink, so a viewer can point at notes left on a chart in another key. */
async function listSetInkOnOtherCharts(
  database: Database,
  actor: Actor,
  input: { setlistId: string; songFileIds: string[] },
): Promise<SetInkChart[]> {
  const songFileIds = parseIds(input.songFileIds, "songFileIds", MAX_INK_FILES_PER_REQUEST);
  const memberOrganizationIds = await listMemberOrganizationIds(database, actor);
  const owners = await requireFileOwners(database, memberOrganizationIds, songFileIds);

  await requireSetlistForFiles(database, actor, input.setlistId, owners);

  if (owners.size === 0) {
    return [];
  }

  const rows = await database
    .selectDistinct({
      songFileId: songFiles.id,
      songId: songFiles.songId,
      musicalKey: songFiles.musicalKey,
    })
    .from(chartInkStrokes)
    .innerJoin(songFiles, eq(chartInkStrokes.songFileId, songFiles.id))
    .where(
      and(
        eq(chartInkStrokes.setlistId, input.setlistId),
        inArray(songFiles.songId, [...new Set([...owners.values()].map((owner) => owner.songId))]),
        notInArray(songFiles.id, songFileIds),
      ),
    );

  return rows.sort((left, right) => left.songFileId.localeCompare(right.songFileId));
}

export {
  listChartInk,
  listFilesWithLastingInk,
  listSetInkOnOtherCharts,
  summarizeChartInk,
  syncChartInk,
};
export type { ChartInkSummary, SetInkChart, SyncChartInkInput, SyncChartInkResult };
