type CliOptions = {
  dryRun: boolean;
  skipFiles: boolean;
  onlyFiles: boolean;
  concurrency: number;
  help: boolean;
};

type MigrationEnv = {
  sourceUrl: string;
  /** Unset with --only-files, which never touches the destination database. */
  destinationUrl: string | null;
  /** Unset when no files are copied (--dry-run or --skip-files). */
  supabaseStorage: { url: string; serviceRoleKey: string } | null;
};

type EnvSource = Record<string, string | undefined>;

const DEFAULT_CONCURRENCY = 4;
const MAX_CONCURRENCY = 32;
const DEFAULT_POSTGRES_PORT = "5432";

const USAGE = [
  "Usage: npx tsx scripts/migrate-from-supabase/main.ts [options]",
  "",
  "  --dry-run          Do the whole database part, then roll it back. Copies no files.",
  "  --skip-files       Migrate the database only.",
  "  --only-files       Copy the stored files only. Does not touch the destination database.",
  "  --concurrency N    Files copied at once (1 to 32, default 4).",
  "  --help             Show this text.",
].join("\n");

class ConfigError extends Error {}

function parseConcurrency(value: string | undefined): number {
  const concurrency = Number(value);

  if (!Number.isInteger(concurrency) || concurrency < 1 || concurrency > MAX_CONCURRENCY) {
    throw new ConfigError(`--concurrency needs a whole number from 1 to ${MAX_CONCURRENCY}`);
  }

  return concurrency;
}

/** Reads the command-line flags, rejecting unknown ones and combinations that cancel out. */
function parseArgs(args: string[]): CliOptions {
  const options: CliOptions = {
    dryRun: false,
    skipFiles: false,
    onlyFiles: false,
    concurrency: DEFAULT_CONCURRENCY,
    help: false,
  };

  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];

    if (argument === "--dry-run") {
      options.dryRun = true;
    } else if (argument === "--skip-files") {
      options.skipFiles = true;
    } else if (argument === "--only-files") {
      options.onlyFiles = true;
    } else if (argument === "--help") {
      options.help = true;
    } else if (argument === "--concurrency") {
      index += 1;
      options.concurrency = parseConcurrency(args[index]);
    } else if (argument.startsWith("--concurrency=")) {
      options.concurrency = parseConcurrency(argument.slice("--concurrency=".length));
    } else {
      throw new ConfigError(`Unknown argument: ${argument}`);
    }
  }

  if (options.onlyFiles && (options.skipFiles || options.dryRun)) {
    throw new ConfigError("--only-files cannot be combined with --skip-files or --dry-run");
  }

  return options;
}

function databaseIdentity(connectionString: string): string {
  try {
    const url = new URL(connectionString);

    return `${url.hostname.toLowerCase()}:${url.port || DEFAULT_POSTGRES_PORT}${url.pathname}`;
  } catch {
    return connectionString.trim();
  }
}

/** Tells whether two connection strings name the same host, port and database, whatever the credentials. */
function isSameDatabase(left: string, right: string): boolean {
  return left.trim() === right.trim() || databaseIdentity(left) === databaseIdentity(right);
}

function listMissingStorageVariables(env: EnvSource): string[] {
  const missing = [
    "SUPABASE_URL",
    "SUPABASE_SERVICE_ROLE_KEY",
    "R2_BUCKET",
    "R2_ACCESS_KEY_ID",
    "R2_SECRET_ACCESS_KEY",
  ].filter((name) => !env[name]);

  if (!env.R2_ACCOUNT_ID && !env.S3_ENDPOINT) {
    missing.push("R2_ACCOUNT_ID (or S3_ENDPOINT)");
  }

  return missing;
}

/**
 * Collects the variables this run needs and throws one error naming every missing one.
 * Values are returned to the caller and never put in a message.
 */
function readEnv(env: EnvSource, options: CliOptions): MigrationEnv {
  const needsDestination = !options.onlyFiles;
  const copiesFiles = !options.dryRun && !options.skipFiles;
  const missing: string[] = [];

  if (!env.SUPABASE_DB_URL) {
    missing.push("SUPABASE_DB_URL");
  }

  if (needsDestination && !env.DATABASE_URL) {
    missing.push("DATABASE_URL");
  }

  if (copiesFiles) {
    missing.push(...listMissingStorageVariables(env));
  }

  if (missing.length > 0) {
    throw new ConfigError(`Missing required environment variables: ${missing.join(", ")}`);
  }

  const sourceUrl = env.SUPABASE_DB_URL as string;
  const destinationUrl = needsDestination ? (env.DATABASE_URL as string) : null;

  if (destinationUrl && isSameDatabase(sourceUrl, destinationUrl)) {
    throw new ConfigError(
      "SUPABASE_DB_URL and DATABASE_URL point at the same database; refusing to run",
    );
  }

  return {
    sourceUrl,
    destinationUrl,
    supabaseStorage: copiesFiles
      ? { url: env.SUPABASE_URL as string, serviceRoleKey: env.SUPABASE_SERVICE_ROLE_KEY as string }
      : null,
  };
}

export { ConfigError, isSameDatabase, parseArgs, readEnv, USAGE };
export type { CliOptions, MigrationEnv };
