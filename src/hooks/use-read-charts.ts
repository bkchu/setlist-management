import { useCallback } from "react";
import { useMutationState, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { readChartMutationKey, useReadChart } from "@/api/chart-readings/read";
import { isServerFnError } from "@/lib/server-fn-error";
import type { SongFile } from "@/types";

/** Reads the given charts, skipping any this device is already reading, and says so once when that fails. */
function useReadCharts(): (charts: SongFile[]) => void {
  const queryClient = useQueryClient();
  const { mutateAsync: readChart } = useReadChart();

  return useCallback(
    (charts) => {
      const idle = charts.filter(
        ({ id }) =>
          queryClient.isMutating({
            mutationKey: readChartMutationKey,
            predicate: ({ state }) => (state.variables as SongFile | undefined)?.id === id,
          }) === 0,
      );

      Promise.all(idle.map((chart) => readChart(chart))).catch((error: unknown) =>
        toast.error(
          isServerFnError(error) && error.code === "invalid"
            ? error.message
            : "The chords couldn't be read. Try again.",
        ),
      );
    },
    [queryClient, readChart],
  );
}

/** Lists the ids of the charts this device is reading, from the tap on, before the server knows about them. */
function useReadingChartIds(): string[] {
  return useMutationState({
    filters: { mutationKey: readChartMutationKey, status: "pending" },
    select: ({ state }) => (state.variables as SongFile).id,
  });
}

export { useReadCharts, useReadingChartIds };
