import type { chartReadings } from "@/db/schema";
import type { ChartReadingSummary } from "@/types/chart-reading";

type ReadingSummaryRow = Pick<
  typeof chartReadings.$inferSelect,
  "status" | "musicalKey" | "unsureCount" | "needsKeyCheck" | "startedAt"
>;

// The browser drives the reading, so one that was closed halfway leaves the chart at "reading" for good.
const STALE_READING_MS = 5 * 60 * 1000;

/** Maps a stored reading to the summary a client gets, counting one that never finished as failed. */
function toReadingSummary(row: ReadingSummaryRow): ChartReadingSummary {
  const isStale =
    row.status === "reading" && Date.now() - row.startedAt.getTime() > STALE_READING_MS;

  return {
    status: isStale ? "failed" : row.status,
    key: row.musicalKey ?? undefined,
    unsureCount: row.unsureCount,
    needsKeyCheck: row.needsKeyCheck,
  };
}

export { toReadingSummary };
export type { ReadingSummaryRow };
