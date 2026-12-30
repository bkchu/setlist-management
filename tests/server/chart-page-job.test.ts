// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Database } from "@/db/client";
import { handleChartPageJob, startChartPageJob } from "@/server/chart-page-job";

const service = vi.hoisted(() => ({ failChartRun: vi.fn(), readQueuedChartPage: vi.fn() }));

vi.mock("@/server/services/chart-readings", () => service);
vi.mock("@/db/client", () => ({ getDb: async () => "live database" }));

const database = "request database" as unknown as Database;
const job = { songFileId: "file-1", runId: "run-1", page: 1, callId: "call-1" };
const fetchMock = vi.fn();

describe("chart page jobs", () => {
  beforeEach(() => {
    vi.stubEnv("BETTER_AUTH_SECRET", "test-secret");
    vi.stubGlobal("fetch", fetchMock.mockReset().mockResolvedValue(new Response(null, { status: 202 })));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    service.failChartRun.mockReset().mockResolvedValue(undefined);
    service.readQueuedChartPage.mockReset().mockResolvedValue(undefined);
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  /** Starts the job the way the live site does and returns the request it sent. */
  async function sendJob(): Promise<Request> {
    vi.stubEnv("AWS_LAMBDA_FUNCTION_NAME", "server");
    await startChartPageJob(database, job, "https://setlist.test");

    const [url, init] = fetchMock.mock.calls[0];

    return new Request(url, init);
  }

  it("should hand the job to the background function on the live site and read it there", async () => {
    const request = await sendJob();

    expect(request.url).toBe("https://setlist.test/.netlify/functions/read-chart-page");
    expect(service.readQueuedChartPage).not.toHaveBeenCalled();
    expect((await handleChartPageJob(request)).status).toBe(204);
    expect(service.readQueuedChartPage).toHaveBeenCalledWith("live database", job);
  });

  it("should read in the same process where there is no background function", async () => {
    await startChartPageJob(database, job, "http://localhost:5173");

    expect(fetchMock).not.toHaveBeenCalled();
    expect(service.readQueuedChartPage).toHaveBeenCalledWith(database, job);
  });

  it("should refuse a job this server didn't sign, or one that was changed", async () => {
    const request = await sendJob();
    const changed = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify({ ...job, runId: "run-2" }),
    });
    const unsigned = new Request(request.url, { method: "POST", body: JSON.stringify(job) });

    expect((await handleChartPageJob(changed)).status).toBe(401);
    expect((await handleChartPageJob(unsigned)).status).toBe(401);
    expect(service.readQueuedChartPage).not.toHaveBeenCalled();
  });

  it("should answer normally when a page can't be read, so Netlify doesn't run the job again", async () => {
    service.readQueuedChartPage.mockRejectedValueOnce(new Error("overloaded"));

    expect((await handleChartPageJob(await sendJob())).status).toBe(204);
  });

  it("should mark the chart failed when the background function doesn't take the job", async () => {
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 500 }));

    await expect(sendJob()).rejects.toThrow("500");
    expect(service.failChartRun).toHaveBeenCalledWith(database, job);
  });
});
