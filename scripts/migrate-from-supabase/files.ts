import type { FilesReport } from "./report";
import { safeErrorMessage } from "./report";

type FetchedObject = { status: "found"; body: Uint8Array } | { status: "missing" };

type FetchObject = (path: string) => Promise<FetchedObject>;

type DestinationStorage = {
  put: (path: string, body: Uint8Array, contentType: string) => Promise<void>;
  /** Optional: when the driver has it, objects already in the destination are not downloaded again. */
  exists?: (path: string) => Promise<boolean>;
};

type FileToCopy = { path: string; contentType: string };

type CopyOptions = {
  files: FileToCopy[];
  storage: DestinationStorage;
  fetchObject: FetchObject;
  concurrency: number;
  retryDelayMs: number;
  log: (message: string) => void;
};

type FetcherOptions = {
  supabaseUrl: string;
  serviceRoleKey: string;
  fetchImpl?: typeof fetch;
};

type CopyOutcome = "copied" | "alreadyPresent" | "missing";

const SOURCE_BUCKET = "song-files";
const MAX_ATTEMPTS = 3;
const DOWNLOAD_TIMEOUT_MS = 120_000;
const PROGRESS_INTERVAL = 25;

function wait(durationMs: number): Promise<void> {
  return new Promise((resolve) => {
    setTimeout(resolve, durationMs);
  });
}

async function readErrorBody(response: Response): Promise<Record<string, unknown>> {
  try {
    const parsed: unknown = JSON.parse(await response.text());

    return typeof parsed === "object" && parsed !== null ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/**
 * Builds the downloader for the `song-files` bucket using the service role key.
 * A missing object comes back as `{ status: "missing" }`; every other failure throws so it is retried.
 */
function createSupabaseObjectFetcher(options: FetcherOptions): FetchObject {
  const fetchImpl = options.fetchImpl ?? fetch;
  const baseUrl = options.supabaseUrl.replace(/\/+$/, "");

  return async (path) => {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    const response = await fetchImpl(
      `${baseUrl}/storage/v1/object/${SOURCE_BUCKET}/${encodedPath}`,
      {
        headers: { Authorization: `Bearer ${options.serviceRoleKey}` },
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
      },
    );

    if (response.ok) {
      return { status: "found", body: new Uint8Array(await response.arrayBuffer()) };
    }

    const errorBody = await readErrorBody(response);
    const message = String(errorBody.message ?? "");
    // Older Supabase Storage versions answer HTTP 400 with `statusCode: "404"` in the body.
    const isNotFound = response.status === 404 || String(errorBody.statusCode) === "404";

    if (isNotFound && /bucket/i.test(message)) {
      throw new Error(`Supabase Storage bucket "${SOURCE_BUCKET}" was not found`);
    }

    if (isNotFound) {
      return { status: "missing" };
    }

    throw new Error(`Supabase Storage answered HTTP ${response.status}`);
  };
}

async function copyOnce(file: FileToCopy, options: CopyOptions): Promise<CopyOutcome> {
  if (options.storage.exists && (await options.storage.exists(file.path))) {
    return "alreadyPresent";
  }

  const fetched = await options.fetchObject(file.path);

  if (fetched.status === "missing") {
    return "missing";
  }

  await options.storage.put(file.path, fetched.body, file.contentType);

  return "copied";
}

async function copyWithRetry(file: FileToCopy, options: CopyOptions): Promise<CopyOutcome> {
  let lastError: unknown;

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
    try {
      return await copyOnce(file, options);
    } catch (error) {
      lastError = error;

      if (attempt < MAX_ATTEMPTS) {
        await wait(options.retryDelayMs * 2 ** (attempt - 1));
      }
    }
  }

  throw lastError;
}

function recordOutcome(report: FilesReport, file: FileToCopy, outcome: CopyOutcome) {
  if (outcome === "missing") {
    report.missing.push(file.path);
  } else if (outcome === "alreadyPresent") {
    report.alreadyPresent += 1;
  } else {
    report.copied += 1;
  }
}

/**
 * Copies each object to the destination under the same path, a few at a time, with three tries each.
 * A missing source object or a file that keeps failing is recorded and never stops the others.
 */
async function copyFiles(options: CopyOptions): Promise<FilesReport> {
  const queue = [...new Map(options.files.map((file) => [file.path, file])).values()];
  const total = queue.length;
  const report: FilesReport = {
    ran: true,
    total,
    copied: 0,
    alreadyPresent: 0,
    missing: [],
    failed: [],
  };
  let finished = 0;

  async function work() {
    for (let file = queue.shift(); file; file = queue.shift()) {
      try {
        recordOutcome(report, file, await copyWithRetry(file, options));
      } catch (error) {
        report.failed.push({ path: file.path, error: safeErrorMessage(error) });
      }

      finished += 1;

      if (finished % PROGRESS_INTERVAL === 0 || finished === total) {
        options.log(`files: ${finished}/${total}`);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.max(1, options.concurrency) }, () => work()));

  report.missing.sort();
  report.failed.sort((left, right) => left.path.localeCompare(right.path));

  return report;
}

export { copyFiles, createSupabaseObjectFetcher };
export type { CopyOptions, DestinationStorage, FetchedObject, FetchObject, FileToCopy };
