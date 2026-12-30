import { openChart } from "@/lib/chart-reading/page-image";
import { MAX_CHARTS_READ_AT_ONCE } from "@/lib/limits";
import { ServerFnError } from "@/lib/server-fn-error";
import { signSongFilePath } from "@/lib/storage";
import {
  failChartReadingFn,
  getChartProgressFn,
  sendChartPageFn,
  startChartReadingFn,
} from "@/server/functions/chart-readings";
import type { SongFile } from "@/types";

type ReadableChart = Pick<SongFile, "id" | "name" | "path"> & {
  /** A person asked, so a chart that failed before may be tried again. */
  isRetry?: boolean;
};

const SIGNED_URL_SECONDS = 60 * 60;
const BUSY_WAIT_MS = 10_000;
const MAX_BUSY_WAITS = 30;
const PROGRESS_INTERVAL_MS = 2000;
// The server counts a page without an answer as failed after 5 minutes.
const MAX_PAGE_WAIT_MS = 5 * 60 * 1000;

let waiting: Array<{ chartId: string; start: () => void }> = [];
let runningCount = 0;
/** Charts a person asked for after their reading was already lined up. */
const askedIds = new Set<string>();
/** Ends the wait of charts the server had no room for. */
const wakeUps = new Map<string, () => void>();

/** Puts charts at the front of the line. */
function moveToFront(chartIds: string[]): void {
  const isMoved = ({ chartId }: { chartId: string }) => chartIds.includes(chartId);

  waiting = [...waiting.filter(isMoved), ...waiting.filter((entry) => !isMoved(entry))];
}

/** Has charts that are already lined up read next, because someone is now looking at them. */
function hurryCharts(chartIds: string[]): void {
  chartIds.forEach((chartId) => {
    askedIds.add(chartId);
    wakeUps.get(chartId)?.();
  });
  moveToFront(chartIds);
}

/** Waits a while before the server is asked again, or until someone wants the chart now. */
async function waitForRoom(chartId: string): Promise<void> {
  await new Promise<void>((resolve) => {
    const timer = setTimeout(resolve, BUSY_WAIT_MS);

    wakeUps.set(chartId, () => {
      clearTimeout(timer);
      resolve();
    });
  });
  wakeUps.delete(chartId);
}

/** Runs a task once this device reads fewer than the allowed number of charts; one that a person asked for goes first. */
async function inTurn<Result>(
  { id, isRetry }: ReadableChart,
  task: () => Promise<Result>,
): Promise<Result> {
  if (runningCount >= MAX_CHARTS_READ_AT_ONCE) {
    await new Promise<void>((resolve) => {
      waiting.push({ chartId: id, start: resolve });

      if (isRetry || askedIds.has(id)) {
        moveToFront([id]);
      }
    });
  }

  runningCount += 1;

  try {
    return await task();
  } finally {
    runningCount -= 1;
    waiting.shift()?.start();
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

/** Tells whether the server is reading as many of the team's charts as it can, on other devices too. */
function isBusyError(error: unknown): boolean {
  return error instanceof ServerFnError && error.code === "busy";
}

/** Waits until a page that was sent is read, rejecting when it can't be; a lost connection only delays the news, because the server keeps reading. */
async function waitForPage(run: { songFileId: string; runId: string }, page: number): Promise<void> {
  const deadline = Date.now() + MAX_PAGE_WAIT_MS;

  // Checked after asking, because an iPad that slept past the deadline may wake to a finished chart.
  do {
    await new Promise((resolve) => setTimeout(resolve, PROGRESS_INTERVAL_MS));

    const progress = await getChartProgressFn({ data: run }).catch((error: unknown) => {
      if (error instanceof ServerFnError && error.code !== "internal") {
        throw error;
      }

      return undefined;
    });

    if (progress?.status === "failed") {
      break;
    }

    if (progress && (progress.status !== "reading" || progress.pagesRead.includes(page))) {
      return;
    }
  } while (Date.now() < deadline);

  throw new Error("The page could not be read");
}

/** Draws every page of a chart and has the server find its chords, rejecting when any page fails; the chart then counts as failed and can be read again. */
async function readOnce(
  chart: ReadableChart,
  open: () => ReturnType<typeof openChart>,
  onStarted: () => void,
): Promise<void> {
  await inTurn(chart, async () => {
    const { pageCount, renderPage } = await open();
    const { runId } = await startChartReadingFn({
      data: {
        songFileId: chart.id,
        pageCount,
        isRetry: chart.isRetry || askedIds.has(chart.id),
      },
    });

    onStarted();

    try {
      for (let page = 1; page <= pageCount; page += 1) {
        const form = new FormData();

        form.set("songFileId", chart.id);
        form.set("runId", runId);
        form.set("page", String(page));
        form.set("image", await renderPage(page));
        await sendChartPageFn({ data: form });
        await waitForPage({ songFileId: chart.id, runId }, page);
      }
    } catch (error) {
      await failChartReadingFn({ data: { songFileId: chart.id, runId } }).catch(() => undefined);
      throw error;
    }
  });
}

/** Reads a chart, trying again later while the team's other devices keep the reader busy. */
async function readChart(chart: ReadableChart, onStarted: () => void): Promise<void> {
  let opened: ReturnType<typeof openChart> | undefined;
  // Every try would download the file again.
  const open = () =>
    (opened ??= downloadChart(chart.path).then((file) => openChart(chart.name, file)));

  for (let waits = 0; ; waits += 1) {
    try {
      await readOnce(chart, open, onStarted);
      askedIds.delete(chart.id);
      return;
    } catch (error) {
      if (!isBusyError(error) || waits >= MAX_BUSY_WAITS) {
        askedIds.delete(chart.id);
        throw error;
      }
    }

    // Someone may have asked while the server was answering, and then it makes room.
    if (!askedIds.has(chart.id)) {
      await waitForRoom(chart.id);
    }
  }
}

export { hurryCharts, readChart };
export type { ReadableChart };
