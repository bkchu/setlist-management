import { sql } from "drizzle-orm";
import { chartReadings } from "@/db/schema";
import type { ChartReadingStatus, ChartReadingSummary } from "@/types/chart-reading";

type ReadingSummaryRow = Pick<
  typeof chartReadings.$inferSelect,
  "status" | "musicalKey" | "unsureCount" | "updatedAt"
> & { misprintCount: number; readKey: string | null };

// The browser drives the reading, so one that was closed halfway leaves the chart at "reading" for good. Every page that comes in starts the wait over.
const STALE_READING_MS = 5 * 60 * 1000;

/** What to select for a reading's summary, so a list of songs never loads every chord. */
const readingSummaryColumns = {
  status: chartReadings.status,
  musicalKey: chartReadings.musicalKey,
  unsureCount: chartReadings.unsureCount,
  misprintCount:
    sql<number>`jsonb_array_length(jsonb_path_query_array(${chartReadings.pages}, '$[*].chords[*] ? (@.isSure == false && exists(@.printed))'))`.mapWith(
      Number,
    ),
  readKey: sql<
    string | null
  >`jsonb_path_query_first(${chartReadings.pages}, '$[*] ? (@.kind == "chords" && @.key != null && @.key != "").key') #>> '{}'`,
  updatedAt: chartReadings.updatedAt,
};

/** Returns a stored reading's status, counting one that never finished as failed. */
function getReadingStatus(
  row: Pick<ReadingSummaryRow, "status" | "updatedAt">,
): ChartReadingStatus {
  const isStale =
    row.status === "reading" && Date.now() - row.updatedAt.getTime() > STALE_READING_MS;

  return isStale ? "failed" : row.status;
}

/** Maps a stored reading to the summary a client gets. */
function toReadingSummary(row: ReadingSummaryRow): ChartReadingSummary {
  return {
    status: getReadingStatus(row),
    key: row.musicalKey ?? undefined,
    readKey: row.readKey ?? undefined,
    unsureCount: row.unsureCount,
    misprintCount: row.misprintCount,
  };
}

export { STALE_READING_MS, getReadingStatus, readingSummaryColumns, toReadingSummary };
export type { ReadingSummaryRow };
