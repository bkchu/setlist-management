import type { Database } from "../../src/db/client";
import { copyFiles } from "./files";
import type { DestinationStorage, FetchObject } from "./files";
import { buildMigrationPlan, TABLE_NAMES } from "./mapping";
import type { MigrationPlan } from "./mapping";
import { createReport, isReportOk, safeErrorMessage } from "./report";
import type { MigrationReport } from "./report";
import { readSource } from "./source";
import type { SourceData, SourceReader } from "./source";
import { writeDatabase } from "./write";

type MigrationOptions = {
  dryRun?: boolean;
  skipFiles?: boolean;
  onlyFiles?: boolean;
  concurrency?: number;
  batchSize?: number;
  retryDelayMs?: number;
  /** Fallback for missing timestamps and the reference for "banned until"; fixed in tests. */
  now?: Date;
};

type MigrationInput = {
  source: SourceReader;
  /** Called once the source has been read, before anything is written or copied. */
  closeSource?: () => Promise<void>;
  destination?: Database;
  storage?: DestinationStorage;
  fetchObject?: FetchObject;
  options?: MigrationOptions;
  log?: (message: string) => void;
};

const DEFAULT_CONCURRENCY = 4;
const DEFAULT_BATCH_SIZE = 500;
const DEFAULT_RETRY_DELAY_MS = 500;

/** Reads every source table, then releases the source so its connection is not held idle through the write and the file copy. */
async function readAndReleaseSource(
  input: MigrationInput,
  log: (message: string) => void,
): Promise<SourceData> {
  try {
    return await readSource(input.source);
  } finally {
    try {
      await input.closeSource?.();
    } catch (error) {
      log(`source: closing the connection failed (ignored): ${safeErrorMessage(error)}`);
    }
  }
}

async function runDatabasePart(
  input: MigrationInput,
  plan: MigrationPlan,
  report: MigrationReport,
  log: (message: string) => void,
): Promise<boolean> {
  if (!input.destination) {
    report.failures.push("database: no destination database was given");

    return false;
  }

  try {
    const result = await writeDatabase({
      destination: input.destination,
      plan,
      dryRun: report.dryRun,
      batchSize: input.options?.batchSize ?? DEFAULT_BATCH_SIZE,
      log,
    });

    for (const name of TABLE_NAMES) {
      report.tables[name] = { ...report.tables[name], ...result.counts[name] };
    }

    report.databaseRan = true;
    report.verification = { ran: true, discrepancies: result.discrepancies };

    return true;
  } catch (error) {
    report.failures.push(`database (rolled back, nothing written): ${safeErrorMessage(error)}`);

    return false;
  }
}

async function runFilesPart(
  input: MigrationInput,
  plan: MigrationPlan,
  report: MigrationReport,
  log: (message: string) => void,
): Promise<void> {
  if (!input.storage || !input.fetchObject) {
    report.failures.push("files: no destination storage or source downloader was given");

    return;
  }

  report.files = await copyFiles({
    files: plan.rows.song_files.map((row) => ({ path: row.path, contentType: row.contentType })),
    storage: input.storage,
    fetchObject: input.fetchObject,
    concurrency: input.options?.concurrency ?? DEFAULT_CONCURRENCY,
    retryDelayMs: input.options?.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS,
    log,
  });
}

/**
 * Reads the Supabase data and releases the source, writes it to the new database in one transaction, then copies the stored files.
 * The returned report says what was written, skipped and missing; `ok` is false when anything failed.
 */
async function runMigration(input: MigrationInput): Promise<MigrationReport> {
  const options = input.options ?? {};
  const log = input.log ?? (() => {});
  const sourceData = await readAndReleaseSource(input, log);
  const plan = buildMigrationPlan(sourceData, options.now ?? new Date());
  const report = createReport(plan, options.dryRun ?? false);
  let databaseOk = true;

  log(`source read: ${sourceData.users.length} users, ${sourceData.songs.length} songs`);

  if (!options.onlyFiles) {
    databaseOk = await runDatabasePart(input, plan, report, log);
  }

  if (databaseOk && !options.dryRun && !options.skipFiles) {
    await runFilesPart(input, plan, report, log);
  }

  report.ok = isReportOk(report);

  return report;
}

export { runMigration };
export type { MigrationInput, MigrationOptions };
