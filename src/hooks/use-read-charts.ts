import { useCallback, useEffect } from "react";
import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { invalidateChartReadings } from "@/api/chart-readings/invalidate";
import { readChartMutationKey, useReadChart } from "@/api/chart-readings/read";
import { hurryCharts } from "@/lib/chart-reading/read-chart";
import { isServerFnError } from "@/lib/server-fn-error";
import type { SongFile } from "@/types";

type ReadingInProgress = { songFileId: string; startedAt: number };

const FOLLOW_INTERVAL_MS = 4000;
// A chart that fails is not tried again behind someone's back, because every try costs money.
const readAheadIds = new Set<string>();

/** Reads the given charts, skipping any this device is already reading. Only a refusal the person can't see on the chart itself, such as the daily limit, is said out loud. */
function useReadCharts(): (charts: SongFile[], options?: { isSilent?: boolean }) => void {
  const queryClient = useQueryClient();
  const { mutateAsync: readChart } = useReadChart();

  return useCallback(
    (charts, { isSilent = false } = {}) => {
      const idle = charts.filter(
        ({ id }) =>
          queryClient.isMutating({
            mutationKey: readChartMutationKey,
            predicate: ({ state }) => (state.variables as SongFile | undefined)?.id === id,
          }) === 0,
      );

      if (!isSilent) {
        const idleIds = new Set(idle.map(({ id }) => id));

        hurryCharts(charts.map(({ id }) => id).filter((id) => !idleIds.has(id)));
      }

      Promise.all(idle.map((chart) => readChart({ ...chart, isRetry: !isSilent }))).catch((error: unknown) => {
        if (!isSilent && isServerFnError(error) && error.code === "invalid") {
          toast.error(error.message);
        }
      });
    },
    [queryClient, readChart],
  );
}

/** Reads charts before anyone asks for another key, so the wait is over by the time they do. */
function useReadAhead(charts: SongFile[]): void {
  const readCharts = useReadCharts();

  useEffect(() => {
    const fresh = charts.filter(({ id }) => !readAheadIds.has(id));

    if (fresh.length > 0) {
      fresh.forEach(({ id }) => readAheadIds.add(id));
      readCharts(fresh, { isSilent: true });
    }
  }, [charts, readCharts]);
}

/** Lists the charts this device is reading, from the tap on, before the server knows about them. */
function useReadingsInProgress(): ReadingInProgress[] {
  return useMutationState({
    filters: { mutationKey: readChartMutationKey, status: "pending" },
    select: ({ state }) => ({
      songFileId: (state.variables as SongFile).id,
      startedAt: state.submittedAt,
    }),
  });
}

/** Keeps asking for news while another device reads one of these charts; nothing else would tell this one it is done. */
function useFollowReadings(charts: SongFile[]): void {
  const queryClient = useQueryClient();
  const inProgress = useReadingsInProgress();
  const isWaiting = charts.some(
    ({ id, reading }) =>
      reading?.status === "reading" && !inProgress.some(({ songFileId }) => songFileId === id),
  );

  useEffect(() => {
    if (!isWaiting) {
      return undefined;
    }

    const interval = window.setInterval(
      () => void invalidateChartReadings(queryClient),
      FOLLOW_INTERVAL_MS,
    );

    return () => window.clearInterval(interval);
  }, [isWaiting, queryClient]);
}

export { useFollowReadings, useReadAhead, useReadCharts, useReadingsInProgress };
export type { ReadingInProgress };
