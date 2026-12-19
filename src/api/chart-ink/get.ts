import { useQuery } from "@tanstack/react-query";
import {
  listFilesWithLastingInkFn,
  listSetInkOnOtherChartsFn,
  summarizeChartInkFn,
} from "@/server/functions/chart-ink";
import { chartInkKeys } from "./keys";

type UseGetChartInkSummaryProps = { songFileId?: string };
type UseGetSetInkOnOtherChartsProps = { setlistId?: string; songFileIds: string[]; isEnabled: boolean };

/** Counts the pen marks on one chart file, asked fresh each time so a delete confirmation never shows an old count. */
function useGetChartInkSummary({ songFileId }: UseGetChartInkSummaryProps) {
  return useQuery({
    queryKey: chartInkKeys.summary(songFileId ?? ""),
    queryFn: () => summarizeChartInkFn({ data: { songFileId: songFileId as string } }),
    enabled: Boolean(songFileId),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  });
}

/** Finds the other charts of the given files' songs that carry the setlist's own ink, asked again each time a viewer opens. */
function useGetSetInkOnOtherCharts({ setlistId, songFileIds, isEnabled }: UseGetSetInkOnOtherChartsProps) {
  return useQuery({
    queryKey: chartInkKeys.setInkOnOtherCharts(setlistId ?? "", songFileIds),
    queryFn: () =>
      listSetInkOnOtherChartsFn({ data: { setlistId: setlistId as string, songFileIds } }),
    enabled: isEnabled && Boolean(setlistId) && songFileIds.length > 0,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

/** Finds which of the given chart files carry ink that shows every time. */
function useGetFilesWithLastingInk({ songFileIds }: { songFileIds: string[] }) {
  return useQuery({
    queryKey: chartInkKeys.filesWithLastingInk(songFileIds),
    queryFn: () => listFilesWithLastingInkFn({ data: { songFileIds } }),
    enabled: songFileIds.length > 0,
    retry: false,
  });
}

export { useGetChartInkSummary, useGetFilesWithLastingInk, useGetSetInkOnOtherCharts };
