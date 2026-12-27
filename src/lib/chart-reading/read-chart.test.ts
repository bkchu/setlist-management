import { beforeEach, describe, expect, it, vi } from "vitest";
import { ServerFnError } from "@/lib/server-fn-error";
import { hurryCharts, readChart } from "./read-chart";

const server = vi.hoisted(() => ({
  startChartReadingFn: vi.fn(),
  readChartPageFn: vi.fn(),
  failChartReadingFn: vi.fn(),
}));
const openChart = vi.hoisted(() => vi.fn());

vi.mock("@/server/functions/chart-readings", () => server);
vi.mock("@/lib/storage", () => ({ signSongFilePath: async (path: string) => `/${path}` }));
vi.mock("@/lib/chart-reading/page-image", () => ({ openChart }));

const chart = { id: "file-1", name: "chart.pdf", path: "chart.pdf" };

describe("readChart", () => {
  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({ ok: true, blob: async () => new Blob(["chart"]) })),
    );
    openChart.mockReset().mockResolvedValue({
      pageCount: 2,
      renderPage: async (page: number) => new Blob([`page ${page}`]),
    });
    server.startChartReadingFn.mockReset().mockResolvedValue({ runId: "run-1" });
    server.readChartPageFn.mockReset().mockResolvedValue(undefined);
    server.failChartReadingFn.mockReset().mockResolvedValue(undefined);
  });

  it("should send every page in order after the server knows about the chart", async () => {
    const onStarted = vi.fn(() => expect(server.readChartPageFn).not.toHaveBeenCalled());

    await readChart(chart, onStarted);

    expect(onStarted).toHaveBeenCalledTimes(1);
    expect(server.startChartReadingFn).toHaveBeenCalledWith({
      data: { songFileId: "file-1", pageCount: 2, isRetry: false },
    });
    expect(
      server.readChartPageFn.mock.calls.map(([{ data }]) => [data.get("page"), data.get("runId")]),
    ).toEqual([
      ["1", "run-1"],
      ["2", "run-1"],
    ]);
  });

  it("should mark the chart as failed and reject when a page can't be read", async () => {
    server.readChartPageFn.mockRejectedValueOnce(new Error("timed out"));

    await expect(readChart(chart, vi.fn())).rejects.toThrow("timed out");
    expect(server.readChartPageFn).toHaveBeenCalledTimes(1);
    expect(server.failChartReadingFn).toHaveBeenCalledWith({
      data: { songFileId: "file-1", runId: "run-1" },
    });
  });

  it("should read at most three charts at the same time", async () => {
    let running = 0;
    let mostRunning = 0;

    server.readChartPageFn.mockImplementation(async () => {
      running += 1;
      mostRunning = Math.max(mostRunning, running);
      await new Promise((resolve) => setTimeout(resolve, 5));
      running -= 1;
    });

    await Promise.all(Array.from({ length: 7 }, () => readChart(chart, vi.fn())));

    expect(mostRunning).toBe(3);
    expect(server.readChartPageFn).toHaveBeenCalledTimes(14);
  });

  it("should read a waiting chart next once someone asks for it", async () => {
    const readings = ["1", "2", "3", "4", "5", "6"].map((id) =>
      readChart({ ...chart, id }, vi.fn()),
    );

    hurryCharts(["6"]);
    await Promise.all(readings);

    const started = server.startChartReadingFn.mock.calls.map(([{ data }]) => data);

    expect(started.map(({ songFileId }) => songFileId)).toEqual(["1", "2", "3", "6", "4", "5"]);
    expect(started[3].isRetry).toBe(true);
  });

  it("should try again later when the team's other devices keep the reader busy, or at once when someone asks", async () => {
    vi.useFakeTimers();

    const busy = new ServerFnError("busy", "Other charts are being read");

    server.startChartReadingFn.mockRejectedValueOnce(busy).mockRejectedValueOnce(busy);

    const reading = readChart(chart, vi.fn());

    await vi.advanceTimersByTimeAsync(9000);
    expect(server.startChartReadingFn).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(server.startChartReadingFn).toHaveBeenCalledTimes(2);

    hurryCharts([chart.id]);
    await reading;
    vi.useRealTimers();

    expect(server.startChartReadingFn).toHaveBeenCalledTimes(3);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(server.readChartPageFn).toHaveBeenCalledTimes(2);
  });
});
