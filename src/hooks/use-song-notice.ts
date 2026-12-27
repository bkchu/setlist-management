import { useGetChartReadings } from "@/api/chart-readings/get";
import { useReadingsInProgress } from "@/hooks/use-read-charts";
import { useTimedNotice } from "@/hooks/use-timed-notice";
import { pickCharts } from "@/lib/chords/chart-key";
import type { ChartPick, ChartSource } from "@/lib/chords/chart-key";
import { findNoticedChart } from "@/lib/chords/chart-notice";
import type { ChartNotice } from "@/lib/chords/chart-notice";
import type { SongFile } from "@/types";
import type { ChartReading } from "@/types/chart-reading";

type SongNotice = {
  pick: ChartPick;
  readingsByFileId: ReadonlyMap<string, ChartReading>;
  /** The chart the notice is about. */
  noticedChart?: SongFile;
  notice?: ChartNotice;
};

/** Finds the charts that show a song in a key, and the one thing to say about them. */
function useSongNotice(song: ChartSource, key: string): SongNotice {
  const inProgress = useReadingsInProgress();
  const pick = pickCharts(song, key);
  const { files, shift, isWrongKey, unread = [] } = pick;
  const { readingsByFileId, isFetching } = useGetChartReadings({
    songFileIds: files.flatMap(({ id, reading }) => (reading ? [id] : [])),
  });
  const isReading = files.some(
    ({ id, reading }) =>
      reading?.status === "reading" || inProgress.some(({ songFileId }) => songFileId === id),
  );
  const noticed = findNoticedChart(files, {
    askedKey: key,
    isReading,
    hasLoadFailed: Boolean(shift) && !isFetching && files.some(({ id }) => !readingsByFileId.has(id)),
    isWrongKey,
    isReadingPointless: unread.length === 0,
  });
  const notice = useTimedNotice(noticed?.notice, noticed?.chart.id);

  return { pick, readingsByFileId, noticedChart: noticed?.chart, notice };
}

export { useSongNotice };
