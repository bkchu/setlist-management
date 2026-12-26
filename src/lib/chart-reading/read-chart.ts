import { openChart } from "@/lib/chart-reading/page-image";
import { signSongFilePath } from "@/lib/storage";
import {
  failChartReadingFn,
  readChartPageFn,
  startChartReadingFn,
} from "@/server/functions/chart-readings";
import type { SongFile } from "@/types";

type ReadableChart = Pick<SongFile, "id" | "name" | "path">;

const SIGNED_URL_SECONDS = 60 * 60;
// The Anthropic account answers only a few requests at once and refuses the rest.
const MAX_CHARTS_AT_ONCE = 3;

const waiting: Array<() => void> = [];
let runningCount = 0;

/** Runs a task once fewer than the allowed number of charts are being read. */
async function inTurn<Result>(task: () => Promise<Result>): Promise<Result> {
  if (runningCount >= MAX_CHARTS_AT_ONCE) {
    await new Promise<void>((resolve) => waiting.push(resolve));
  }

  runningCount += 1;

  try {
    return await task();
  } finally {
    runningCount -= 1;
    waiting.shift()?.();
  }
}

/** Downloads a chart, throwing when it is not there. */
async function downloadChart(path: string): Promise<Blob> {
  const response = await fetch(await signSongFilePath(path, SIGNED_URL_SECONDS));

  if (!response.ok) {
    throw new Error(`The chart could not be downloaded (${response.status})`);
  }

  return response.blob();
}

/** Draws every page of a chart and has the server find its chords, rejecting when any page fails; the chart then counts as failed and can be read again. */
async function readChart(chart: ReadableChart, onStarted: () => void): Promise<void> {
  await inTurn(async () => {
    const { pageCount, renderPage } = await openChart(
      chart.name,
      await downloadChart(chart.path),
    );
    const { runId } = await startChartReadingFn({ data: { songFileId: chart.id, pageCount } });

    onStarted();

    try {
      for (let page = 1; page <= pageCount; page += 1) {
        const form = new FormData();

        form.set("songFileId", chart.id);
        form.set("runId", runId);
        form.set("page", String(page));
        form.set("image", await renderPage(page));
        await readChartPageFn({ data: form });
      }
    } catch (error) {
      await failChartReadingFn({ data: { songFileId: chart.id, runId } }).catch(() => undefined);
      throw error;
    }
  });
}

export { readChart };
export type { ReadableChart };
