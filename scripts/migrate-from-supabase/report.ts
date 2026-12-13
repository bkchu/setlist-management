import { sumCounts, TABLE_NAMES } from "./mapping";
import type { MigrationPlan, PlanDetails, PlannedTable, TableName } from "./mapping";

type TableReport = PlannedTable & { inserted: number; alreadyPresent: number };

type FailedFile = { path: string; error: string };

type FilesReport = {
  /** False when the copy did not run: dry run, --skip-files, or the database part failed. */
  ran: boolean;
  total: number;
  copied: number;
  alreadyPresent: number;
  missing: string[];
  failed: FailedFile[];
};

type VerificationReport = { ran: boolean; discrepancies: string[] };

type MigrationReport = {
  dryRun: boolean;
  databaseRan: boolean;
  tables: Record<TableName, TableReport>;
  details: PlanDetails;
  files: FilesReport;
  verification: VerificationReport;
  failures: string[];
  ok: boolean;
};

const COLUMNS = ["source", "derived", "mapped", "inserted", "present", "skipped"] as const;
const NAME_WIDTH = 15;
const NUMBER_WIDTH = 9;

/** Starts a report from the plan, with nothing written or copied yet. */
function createReport(plan: MigrationPlan, dryRun: boolean): MigrationReport {
  const tables = Object.fromEntries(
    TABLE_NAMES.map((name) => [name, { ...plan.tables[name], inserted: 0, alreadyPresent: 0 }]),
  ) as Record<TableName, TableReport>;

  return {
    dryRun,
    databaseRan: false,
    tables,
    details: plan.details,
    files: { ran: false, total: 0, copied: 0, alreadyPresent: 0, missing: [], failed: [] },
    verification: { ran: false, discrepancies: [] },
    failures: [],
    ok: false,
  };
}

/** Decides the exit status: any failure, failed file or discrepancy makes the run not ok. */
function isReportOk(report: MigrationReport): boolean {
  return (
    report.failures.length === 0 &&
    report.files.failed.length === 0 &&
    report.verification.discrepancies.length === 0
  );
}

/**
 * Describes an error without its query parameters.
 * Drizzle puts every bound value in its message, and for the account insert those are password hashes.
 */
function safeErrorMessage(error: unknown): string {
  if (!(error instanceof Error)) {
    return "unknown error";
  }

  const isQueryError = "query" in error && "params" in error;

  if (!isQueryError) {
    return error.message;
  }

  const statement = String((error as { query: unknown }).query).slice(0, 60);
  const cause = error.cause instanceof Error ? error.cause.message : "no cause given";

  return `query failed (${statement}...): ${cause}`;
}

function formatCounts(counts: Record<string, number>): string {
  return Object.entries(counts)
    .filter(([, count]) => count > 0)
    .map(([reason, count]) => `${reason}: ${count}`)
    .join("; ");
}

function formatTableRows(report: MigrationReport): string[] {
  const header =
    "table".padEnd(NAME_WIDTH) + COLUMNS.map((column) => column.padStart(NUMBER_WIDTH)).join("");
  const rows = TABLE_NAMES.map((name) => {
    const table = report.tables[name];
    const numbers = [
      table.source,
      table.derived,
      table.mapped,
      table.inserted,
      table.alreadyPresent,
      sumCounts(table.skipped),
    ];

    return (
      name.padEnd(NAME_WIDTH) +
      numbers.map((count) => String(count).padStart(NUMBER_WIDTH)).join("")
    );
  });

  return [header, ...rows];
}

function formatNamedCounts(report: MigrationReport, field: "skipped" | "notes"): string[] {
  return TABLE_NAMES.map((name) => ({ name, text: formatCounts(report.tables[name][field]) }))
    .filter((line) => line.text !== "")
    .map((line) => `  ${line.name}: ${line.text}`);
}

function formatDetails(details: PlanDetails): string[] {
  const lines: string[] = [];

  if (details.bannedUserIds.length > 0) {
    lines.push(`  banned users, migrated anyway: ${details.bannedUserIds.join(", ")}`);
  }

  if (details.nonBcryptHashUserIds.length > 0) {
    lines.push(
      `  users whose hash is not bcrypt, cannot sign in with a password: ${details.nonBcryptHashUserIds.join(", ")}`,
    );
  }

  if (details.ownerlessOrganizationIds.length > 0) {
    lines.push(
      `  organizations whose owner did not migrate: ${details.ownerlessOrganizationIds.join(", ")}`,
    );
  }

  if (details.unknownRoles.length > 0) {
    lines.push(`  unknown role values: ${details.unknownRoles.join(", ")}`);
  }

  for (const duplicate of details.duplicateFilePaths) {
    lines.push(`  duplicate file path dropped: ${duplicate.path} (song ${duplicate.songId})`);
  }

  return lines;
}

function formatFiles(files: FilesReport): string[] {
  if (!files.ran) {
    return ["  not copied in this run"];
  }

  return [
    `  total ${files.total}, copied ${files.copied}, already present ${files.alreadyPresent}, missing ${files.missing.length}, failed ${files.failed.length}`,
    ...files.missing.map((path) => `  missing: ${path}`),
    ...files.failed.map((failure) => `  failed: ${failure.path} (${failure.error})`),
  ];
}

function formatVerification(verification: VerificationReport): string[] {
  if (!verification.ran) {
    return ["  not run"];
  }

  if (verification.discrepancies.length === 0) {
    return ["  no discrepancies"];
  }

  return verification.discrepancies.map((discrepancy) => `  - ${discrepancy}`);
}

function section(title: string, lines: string[]): string[] {
  return lines.length === 0 ? [] : ["", title, ...lines];
}

/** Renders the report as plain text holding counts, ids and storage paths only. */
function formatReport(report: MigrationReport): string {
  const mode = report.dryRun ? "DRY RUN, rolled back, nothing was written" : "real run";
  const database = report.databaseRan ? formatTableRows(report) : ["  database part did not run"];

  return [
    `Supabase migration report (${mode})`,
    ...section("Database", database),
    ...section("Skipped rows", formatNamedCounts(report, "skipped")),
    ...section("Notes", formatNamedCounts(report, "notes")),
    ...section("Details", formatDetails(report.details)),
    ...section("Files", formatFiles(report.files)),
    ...section("Verification", formatVerification(report.verification)),
    ...section(
      "Failures",
      report.failures.map((failure) => `  - ${failure}`),
    ),
    "",
    `Result: ${report.ok ? "OK" : "FAILED"}`,
  ].join("\n");
}

export { createReport, formatReport, isReportOk, safeErrorMessage };
export type { FailedFile, FilesReport, MigrationReport, TableReport, VerificationReport };
