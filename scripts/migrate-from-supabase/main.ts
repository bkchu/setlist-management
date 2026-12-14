import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import type { Database } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { getStorage } from "../../src/server/storage";
import { createSupabaseObjectFetcher } from "./files";
import { ConfigError, parseArgs, readEnv, USAGE } from "./options";
import type { MigrationEnv } from "./options";
import { formatReport, safeErrorMessage } from "./report";
import { runMigration } from "./run";
import { connectPgSource } from "./source";

type Destination = { database: Database; close: () => Promise<void> };

function openDestination(env: MigrationEnv): Destination | null {
  if (!env.destinationUrl) {
    return null;
  }

  // One connection is enough: the whole database part is a single transaction.
  const pool = new pg.Pool({ connectionString: env.destinationUrl, max: 1 });

  return {
    database: drizzle(pool, { schema }) as unknown as Database,
    close: () => pool.end(),
  };
}

function log(message: string) {
  console.log(`[migrate] ${message}`);
}

/** Closes a connection without letting a failure to close change the outcome of a run that already finished. */
async function closeQuietly(name: string, close: () => Promise<void>): Promise<void> {
  try {
    await close();
  } catch (error) {
    log(`${name}: closing the connection failed (ignored): ${safeErrorMessage(error)}`);
  }
}

async function main(): Promise<number> {
  const options = parseArgs(process.argv.slice(2));

  if (options.help) {
    console.log(USAGE);

    return 0;
  }

  const env = readEnv(process.env, options);
  const source = await connectPgSource(env.sourceUrl, (error) =>
    log(`source: connection error (ignored): ${safeErrorMessage(error)}`),
  );
  const destination = openDestination(env);

  try {
    const report = await runMigration({
      source: source.reader,
      closeSource: source.close,
      destination: destination?.database,
      storage: env.supabaseStorage ? getStorage() : undefined,
      fetchObject: env.supabaseStorage
        ? createSupabaseObjectFetcher({
            supabaseUrl: env.supabaseStorage.url,
            serviceRoleKey: env.supabaseStorage.serviceRoleKey,
          })
        : undefined,
      options,
      log,
    });

    console.log(`\n${formatReport(report)}`);

    return report.ok ? 0 : 1;
  } finally {
    await closeQuietly("source", source.close);

    if (destination) {
      await closeQuietly("destination", destination.close);
    }
  }
}

main()
  .then((exitCode) => {
    process.exitCode = exitCode;
  })
  .catch((error: unknown) => {
    const prefix = error instanceof ConfigError ? "Configuration error" : "Migration failed";

    console.error(`${prefix}: ${safeErrorMessage(error)}`);

    if (error instanceof ConfigError) {
      console.error(`\n${USAGE}`);
    }

    process.exitCode = 1;
  });
