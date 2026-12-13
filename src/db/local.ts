import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import type { Database } from "./client";
import * as schema from "./schema";

const MIGRATIONS_FOLDER = "drizzle";

/**
 * Postgres running inside the Node process, for local dev and tests when DATABASE_URL is unset.
 * Pass "memory" for a throwaway database.
 */
async function createLocalDatabase(
  dataDir = process.env.PGLITE_DIR ?? ".data/pglite",
): Promise<Database> {
  const inMemory = dataDir === "memory";

  if (!inMemory) {
    mkdirSync(dataDir, { recursive: true });
  }

  const client = inMemory ? new PGlite() : new PGlite(dataDir);
  const database = drizzle(client, { schema });

  await migrate(database, { migrationsFolder: MIGRATIONS_FOLDER });

  return database as unknown as Database;
}

export { createLocalDatabase };
