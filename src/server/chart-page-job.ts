import { createHmac, timingSafeEqual } from "node:crypto";
import { getDb } from "@/db/client";
import type { Database } from "@/db/client";
import { failChartRun, readQueuedChartPage } from "@/server/services/chart-readings";
import type { ChartPageJob } from "@/server/services/chart-readings";

const FUNCTION_PATH = "/.netlify/functions/read-chart-page";
const SIGNATURE_HEADER = "x-job-signature";
const ACCEPTED = 202;

/** Tells whether this server is a Netlify function, which is stopped soon after it answers. */
function isServerless(): boolean {
  return Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
}

/** Signs a job, so nobody outside the server can start one and spend money. */
function signJob(body: string): string {
  const secret = process.env.BETTER_AUTH_SECRET;

  if (!secret) {
    throw new Error("BETTER_AUTH_SECRET is required to read charts in the background");
  }

  return createHmac("sha256", secret).update(`chart-page-job\n${body}`).digest("hex");
}

function isSignedJob(body: string, signature: string): boolean {
  const expected = Buffer.from(signJob(body));
  const received = Buffer.from(signature);

  return expected.length === received.length && timingSafeEqual(expected, received);
}

/** Reads a queued page and only logs a failure: it is already saved on the chart, and an error would make Netlify run and pay for the job again. */
async function runJob(database: Database, job: ChartPageJob): Promise<void> {
  try {
    await readQueuedChartPage(database, job);
  } catch (error) {
    console.error("Could not read a chart page", error);
  }
}

/** Starts reading a queued page without waiting for it, marking the chart as failed when that can't start. */
async function startChartPageJob(
  database: Database,
  job: ChartPageJob,
  origin: string,
): Promise<void> {
  if (!isServerless()) {
    void runJob(database, job);
    return;
  }

  const body = JSON.stringify(job);

  try {
    const response = await fetch(new URL(FUNCTION_PATH, origin), {
      method: "POST",
      headers: { "content-type": "application/json", [SIGNATURE_HEADER]: signJob(body) },
      body,
    });

    if (response.status !== ACCEPTED) {
      throw new Error(`The background function answered ${response.status}`);
    }
  } catch (error) {
    await failChartRun(database, job);
    throw error;
  }
}

/** Answers the background function: reads the page of a job this server signed. */
async function handleChartPageJob(request: Request): Promise<Response> {
  const body = await request.text();

  if (!isSignedJob(body, request.headers.get(SIGNATURE_HEADER) ?? "")) {
    return new Response("Unauthorized", { status: 401 });
  }

  await runJob(await getDb(), JSON.parse(body) as ChartPageJob);

  return new Response(null, { status: 204 });
}

export { handleChartPageJob, startChartPageJob };
