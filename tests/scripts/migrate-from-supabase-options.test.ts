// @vitest-environment node
import { DrizzleQueryError } from "drizzle-orm/errors";
import { describe, expect, it } from "vitest";
import { buildMigrationPlan } from "../../scripts/migrate-from-supabase/mapping";
import {
  ConfigError,
  isSameDatabase,
  parseArgs,
  readEnv,
} from "../../scripts/migrate-from-supabase/options";
import {
  createReport,
  formatReport,
  isReportOk,
  safeErrorMessage,
} from "../../scripts/migrate-from-supabase/report";

const SOURCE_URL = "postgresql://postgres:source-secret@db.project.supabase.co:5432/postgres";
const DESTINATION_URL = "postgresql://app:destination-secret@new-host.example.com/setlists";

const FULL_ENV = {
  SUPABASE_DB_URL: SOURCE_URL,
  DATABASE_URL: DESTINATION_URL,
  SUPABASE_URL: "https://project.supabase.co",
  SUPABASE_SERVICE_ROLE_KEY: "service-role-secret",
  R2_BUCKET: "song-files",
  R2_ACCESS_KEY_ID: "access-key",
  R2_SECRET_ACCESS_KEY: "r2-secret",
  R2_ACCOUNT_ID: "account",
};

function emptyReport() {
  const plan = buildMigrationPlan(
    {
      users: [],
      identities: [],
      organizations: [],
      memberships: [],
      songs: [],
      setlists: [],
      setlistSongs: [],
      userSettings: [],
      joinCodes: [],
    },
    new Date("2025-07-01T00:00:00Z"),
  );

  return createReport(plan, false);
}

describe("parseArgs", () => {
  it("should default to a real run that copies files four at a time", () => {
    expect(parseArgs([])).toEqual({
      dryRun: false,
      skipFiles: false,
      onlyFiles: false,
      concurrency: 4,
      help: false,
    });
  });

  it("should read every flag and both spellings of concurrency", () => {
    expect(parseArgs(["--dry-run", "--skip-files", "--concurrency", "8"])).toMatchObject({
      dryRun: true,
      skipFiles: true,
      concurrency: 8,
    });
    expect(parseArgs(["--only-files", "--concurrency=2"])).toMatchObject({
      onlyFiles: true,
      concurrency: 2,
    });
    expect(parseArgs(["--help"]).help).toBe(true);
  });

  it("should reject unknown flags, bad concurrency values and flags that cancel out", () => {
    expect(() => parseArgs(["--force"])).toThrow(new ConfigError("Unknown argument: --force"));
    expect(() => parseArgs(["--concurrency"])).toThrow(/whole number from 1 to 32/);
    expect(() => parseArgs(["--concurrency", "0"])).toThrow(ConfigError);
    expect(() => parseArgs(["--concurrency=2.5"])).toThrow(ConfigError);
    expect(() => parseArgs(["--concurrency", "99"])).toThrow(ConfigError);
    expect(() => parseArgs(["--only-files", "--skip-files"])).toThrow(/cannot be combined/);
    expect(() => parseArgs(["--only-files", "--dry-run"])).toThrow(/cannot be combined/);
  });
});

describe("readEnv", () => {
  it("should name every missing variable in one error", () => {
    expect(() => readEnv({}, parseArgs([]))).toThrow(
      new ConfigError(
        "Missing required environment variables: SUPABASE_DB_URL, DATABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY, R2_ACCOUNT_ID (or S3_ENDPOINT)",
      ),
    );
  });

  it("should return the values when everything is set", () => {
    expect(readEnv(FULL_ENV, parseArgs([]))).toEqual({
      sourceUrl: SOURCE_URL,
      destinationUrl: DESTINATION_URL,
      supabaseStorage: {
        url: "https://project.supabase.co",
        serviceRoleKey: "service-role-secret",
      },
    });
  });

  it("should accept S3_ENDPOINT in place of R2_ACCOUNT_ID", () => {
    const env = { ...FULL_ENV, R2_ACCOUNT_ID: undefined, S3_ENDPOINT: "http://localhost:9000" };

    expect(() => readEnv(env, parseArgs([]))).not.toThrow();
  });

  it("should need only the two database URLs for a dry run or with --skip-files", () => {
    const env = { SUPABASE_DB_URL: SOURCE_URL, DATABASE_URL: DESTINATION_URL };

    expect(readEnv(env, parseArgs(["--dry-run"])).supabaseStorage).toBeNull();
    expect(readEnv(env, parseArgs(["--skip-files"])).supabaseStorage).toBeNull();
    expect(() => readEnv({ SUPABASE_DB_URL: SOURCE_URL }, parseArgs(["--dry-run"]))).toThrow(
      "Missing required environment variables: DATABASE_URL",
    );
  });

  it("should not need the destination database with --only-files", () => {
    const env = { ...FULL_ENV, DATABASE_URL: undefined };

    expect(readEnv(env, parseArgs(["--only-files"])).destinationUrl).toBeNull();
  });

  it("should refuse to run when both URLs point at the same database", () => {
    const sameWithOtherLogin =
      "postgres://other:pw@DB.project.supabase.co/postgres?sslmode=require";

    expect(() => readEnv({ ...FULL_ENV, DATABASE_URL: SOURCE_URL }, parseArgs([]))).toThrow(
      /same database/,
    );
    expect(() => readEnv({ ...FULL_ENV, DATABASE_URL: sameWithOtherLogin }, parseArgs([]))).toThrow(
      /same database/,
    );
  });

  it("should never put a secret or a connection string in an error", () => {
    const attempts = [
      () => readEnv({ ...FULL_ENV, DATABASE_URL: SOURCE_URL }, parseArgs([])),
      () => readEnv({ ...FULL_ENV, R2_BUCKET: undefined }, parseArgs([])),
    ];

    for (const attempt of attempts) {
      let message = "";

      try {
        attempt();
      } catch (error) {
        message = (error as Error).message;
      }

      expect(message).not.toBe("");
      expect(message).not.toMatch(/secret|postgres(ql)?:\/\//);
    }
  });
});

describe("isSameDatabase", () => {
  it("should compare host, port and database name, treating a missing port as 5432", () => {
    expect(isSameDatabase("postgres://a:b@host/db", "postgres://c:d@host:5432/db")).toBe(true);
    expect(isSameDatabase("postgres://a:b@host/db", "postgres://a:b@host/other")).toBe(false);
    expect(isSameDatabase("postgres://a:b@host:5432/db", "postgres://a:b@host:6543/db")).toBe(
      false,
    );
    expect(isSameDatabase("not a url", " not a url ")).toBe(true);
  });
});

describe("safeErrorMessage", () => {
  it("should drop the bound parameters of a failed Drizzle query", () => {
    const error = new DrizzleQueryError(
      'insert into "account" ("id", "password") values ($1, $2)',
      ["some-id", "$2a$10$super-secret-hash"],
      new Error('duplicate key value violates unique constraint "account_pkey"'),
    );
    const message = safeErrorMessage(error);

    expect(error.message).toContain("super-secret-hash");
    expect(message).not.toContain("super-secret-hash");
    expect(message).toContain('duplicate key value violates unique constraint "account_pkey"');
    expect(message).toContain('insert into "account"');
  });

  it("should pass through plain errors and name anything that is not an error", () => {
    expect(safeErrorMessage(new Error("connect ECONNREFUSED"))).toBe("connect ECONNREFUSED");
    expect(safeErrorMessage("boom")).toBe("unknown error");
  });
});

describe("report", () => {
  it("should be ok only with no failures, failed files or discrepancies", () => {
    const report = emptyReport();

    expect(isReportOk(report)).toBe(true);
    expect(isReportOk({ ...report, failures: ["database: down"] })).toBe(false);
    expect(
      isReportOk({
        ...report,
        verification: { ran: true, discrepancies: ["user: destination holds 5 rows, expected 4"] },
      }),
    ).toBe(false);
    expect(
      isReportOk({
        ...report,
        files: { ...report.files, failed: [{ path: "a.pdf", error: "boom" }] },
      }),
    ).toBe(false);
    expect(isReportOk({ ...report, files: { ...report.files, missing: ["a.pdf"] } })).toBe(true);
  });

  it("should list missing and failed paths, discrepancies and failures in the text", () => {
    const report = emptyReport();
    const text = formatReport({
      ...report,
      databaseRan: true,
      files: {
        ran: true,
        total: 3,
        copied: 1,
        alreadyPresent: 0,
        missing: ["org/gone.pdf"],
        failed: [{ path: "org/bad.pdf", error: "Supabase Storage answered HTTP 500" }],
      },
      verification: { ran: true, discrepancies: ["songs: destination holds 3 rows, expected 2"] },
      failures: ["database (rolled back, nothing written): down"],
    });

    expect(text).toContain("total 3, copied 1, already present 0, missing 1, failed 1");
    expect(text).toContain("missing: org/gone.pdf");
    expect(text).toContain("failed: org/bad.pdf (Supabase Storage answered HTTP 500)");
    expect(text).toContain("- songs: destination holds 3 rows, expected 2");
    expect(text).toContain("- database (rolled back, nothing written): down");
    expect(text).toContain("Result: FAILED");
  });
});
