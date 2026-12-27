import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { refreshOnReturn } from "@/api/refresh-on-return";
import { canHoldInk } from "@/components/charts/ink/ink-id";
import { listChartReadingsFn } from "@/server/functions/chart-readings";
import type { ChartReading } from "@/types/chart-reading";
import { chartReadingKeys } from "./keys";

const NO_READINGS: ReadonlyMap<string, ChartReading> = new Map();

/** Loads the chords of the given chart files by file id. They stay in memory for a day, so an open app can still change keys when the connection drops. */
function useGetChartReadings({ songFileIds }: { songFileIds: string[] }) {
  // A file that was only just picked has a made-up id until its song is saved.
  const savedIds = [...new Set(songFileIds)].filter(canHoldInk).sort();
  const { data, isFetching, isError } = useQuery({
    queryKey: chartReadingKeys.list(savedIds),
    queryFn: () => listChartReadingsFn({ data: { songFileIds: savedIds } }),
    enabled: savedIds.length > 0,
    ...refreshOnReturn,
    gcTime: 24 * 60 * 60 * 1000,
    placeholderData: (previous) => previous,
  });
  const readingsByFileId = useMemo(
    () =>
      data
        ? new Map(
            // One that is not finished has no chords yet, which would pass for a chart without any.
            data
              .filter(({ status }) => status !== "reading" && status !== "failed")
              .map((reading) => [reading.songFileId, reading]),
          )
        : NO_READINGS,
    [data],
  );

  return { readingsByFileId, isFetching, isError };
}

export { useGetChartReadings };
