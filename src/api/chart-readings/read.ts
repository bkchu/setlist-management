import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { listCharts } from "@/lib/chords/chart-key";
import { isImage, isPDF } from "@/lib/utils";
import { readChart } from "@/lib/chart-reading/read-chart";
import type { ReadableChart } from "@/lib/chart-reading/read-chart";
import type { Song } from "@/types";
import { invalidateChartReadings } from "./invalidate";

const readChartMutationKey = ["chart-readings", "read"];

/** Reads one chart, showing it as being read as soon as the server knows. */
async function readAndRefresh(queryClient: QueryClient, chart: ReadableChart): Promise<void> {
  try {
    await readChart(chart, () => void invalidateChartReadings(queryClient));
  } finally {
    void invalidateChartReadings(queryClient);
  }
}

/** Reads charts that were just uploaded without holding anything up; one that fails stays uploaded and offers another try on the song page. */
function readUploadedCharts(queryClient: QueryClient, song: Song, paths: string[]): void {
  const uploaded = new Set(paths);
  const charts = listCharts(song).filter(
    (file) => uploaded.has(file.path) && (isImage(file.name) || isPDF(file.name)),
  );

  charts.forEach((chart) => {
    // Goes through the same list as a reading someone asks for, so no screen starts a second one.
    queryClient
      .getMutationCache()
      .build(queryClient, {
        mutationKey: readChartMutationKey,
        mutationFn: (uploadedChart: ReadableChart) => readAndRefresh(queryClient, uploadedChart),
      })
      .execute(chart)
      .catch((error: unknown) => {
        console.error("Could not read an uploaded chart", error);
      });
  });
}

/** Mutation that reads one chart because someone asked for it. */
function useReadChart() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: readChartMutationKey,
    mutationFn: (chart: ReadableChart) => readAndRefresh(queryClient, chart),
  });
}

export { readChartMutationKey, readUploadedCharts, useReadChart };
