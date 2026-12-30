import { drizzle } from "drizzle-orm/node-postgres";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import pg from "pg";
import * as schema from "./schema";

type Database = PgDatabase<PgQueryResultHKT, typeof schema>;
type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];
type DatabaseOrTransaction = Database | Transaction;

let databasePromise: Promise<Database> | undefined;

async function createDatabase(): Promise<Database> {
  const connectionString = process.env.DATABASE_URL;

  if (connectionString) {
    const pool = new pg.Pool({
      connectionString,
      max: Number(process.env.DATABASE_POOL_MAX ?? 3),
    });

    // Without a listener, Node stops the whole server when the database closes a connection nobody is using.
    // Only the message is logged, because the error also holds the connection's password.
    pool.on("error", (error) => console.error("Idle database connection closed:", error.message));

    return drizzle(pool, { schema }) as unknown as Database;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error("DATABASE_URL is required in production");
  }

  const { createLocalDatabase } = await import("./local");

  return createLocalDatabase();
}

function getDb(): Promise<Database> {
  databasePromise ??= createDatabase();

  return databasePromise;
}

function setDbForTests(database: Database | undefined) {
  databasePromise = database ? Promise.resolve(database) : undefined;
}

export { getDb, setDbForTests };
export type { Database, DatabaseOrTransaction, Transaction };
