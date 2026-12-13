import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import type { AnyPgColumn, PgTable } from "drizzle-orm/pg-core";
import type { Database, DatabaseOrTransaction, Transaction } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { sumCounts, TABLE_NAMES } from "./mapping";
import type { MigrationPlan, PlannedTable, PlanRows, TableName } from "./mapping";

type AnyRow = Record<string, unknown>;

type WriteStep = {
  name: TableName;
  table: PgTable;
  key: AnyPgColumn;
  keyField: string;
  rows: AnyRow[];
  /** A second unique column that `ON CONFLICT (primary key)` does not cover. */
  unique?: { column: AnyPgColumn; field: string };
};

type InsertCounts = { inserted: number; alreadyPresent: number };

type WriteResult = {
  counts: Record<TableName, InsertCounts>;
  discrepancies: string[];
};

type WriteOptions = {
  destination: Database;
  plan: MigrationPlan;
  dryRun: boolean;
  batchSize: number;
  log: (message: string) => void;
};

const MAX_LISTED_IDS = 20;
const LOOKUP_CHUNK_SIZE = 1000;

class DryRunRollback extends Error {}

class DestinationConflictError extends Error {}

function createWriteSteps(rows: PlanRows): WriteStep[] {
  const { user, account, organization, member } = schema;
  const { songs, songFiles, setlists, setlistSongs, userSettings, joinCodes } = schema;

  return [
    {
      name: "user",
      table: user,
      key: user.id,
      keyField: "id",
      rows: rows.user,
      unique: { column: user.email, field: "email" },
    },
    { name: "account", table: account, key: account.id, keyField: "id", rows: rows.account },
    {
      name: "organization",
      table: organization,
      key: organization.id,
      keyField: "id",
      rows: rows.organization,
      unique: { column: organization.slug, field: "slug" },
    },
    { name: "member", table: member, key: member.id, keyField: "id", rows: rows.member },
    { name: "songs", table: songs, key: songs.id, keyField: "id", rows: rows.songs },
    {
      name: "song_files",
      table: songFiles,
      key: songFiles.id,
      keyField: "id",
      rows: rows.song_files,
      unique: { column: songFiles.path, field: "path" },
    },
    { name: "setlists", table: setlists, key: setlists.id, keyField: "id", rows: rows.setlists },
    {
      name: "setlist_songs",
      table: setlistSongs,
      key: setlistSongs.id,
      keyField: "id",
      rows: rows.setlist_songs,
    },
    {
      name: "user_settings",
      table: userSettings,
      key: userSettings.userId,
      keyField: "userId",
      rows: rows.user_settings,
    },
    {
      name: "join_codes",
      table: joinCodes,
      key: joinCodes.id,
      keyField: "id",
      rows: rows.join_codes,
      unique: { column: joinCodes.code, field: "code" },
    },
  ];
}

function listIds(ids: string[]): string {
  const shown = ids.slice(0, MAX_LISTED_IDS).join(", ");

  return ids.length > MAX_LISTED_IDS ? `${shown}, and ${ids.length - MAX_LISTED_IDS} more` : shown;
}

function chunk<Item>(items: Item[], size: number): Item[][] {
  const chunks: Item[][] = [];

  for (let start = 0; start < items.length; start += size) {
    chunks.push(items.slice(start, start + size));
  }

  return chunks;
}

/**
 * Refuses a destination that is itself a Supabase database.
 * The same project is reachable under two host names (direct and pooler), so comparing URLs is not enough.
 */
async function assertDestinationIsNotSupabase(destination: DatabaseOrTransaction): Promise<void> {
  const rows = await destination
    .select({ found: sql<boolean>`to_regclass('auth.users') is not null` })
    .from(sql`(select 1) as probe`);

  if (rows[0]?.found) {
    throw new DestinationConflictError(
      "the destination has an auth.users table, so it looks like a Supabase database; refusing to write to it",
    );
  }
}

async function findUniqueConflicts(transaction: Transaction, step: WriteStep): Promise<string[]> {
  const unique = step.unique;

  if (!unique) {
    return [];
  }

  const keyByValue = new Map(
    step.rows.map((row) => [String(row[unique.field]), String(row[step.keyField])]),
  );
  const conflictingIds: string[] = [];

  for (const values of chunk([...keyByValue.keys()], LOOKUP_CHUNK_SIZE)) {
    const existing = await transaction
      .select({ key: step.key, value: unique.column })
      .from(step.table)
      .where(inArray(unique.column, values));

    for (const found of existing) {
      const sourceKey = keyByValue.get(String(found.value));

      if (sourceKey && sourceKey !== String(found.key)) {
        conflictingIds.push(sourceKey);
      }
    }
  }

  if (conflictingIds.length === 0) {
    return [];
  }

  return [
    `${step.name}: ${conflictingIds.length} source rows share a ${unique.field} with a different row already in the destination (source ids: ${listIds(conflictingIds)})`,
  ];
}

async function insertStep(
  transaction: Transaction,
  step: WriteStep,
  batchSize: number,
): Promise<InsertCounts> {
  let inserted = 0;

  for (const batch of chunk(step.rows, batchSize)) {
    const returned = await transaction
      .insert(step.table)
      .values(batch)
      .onConflictDoNothing({ target: step.key })
      .returning({ key: step.key });

    inserted += returned.length;
  }

  return { inserted, alreadyPresent: step.rows.length - inserted };
}

/** Checks that every source row is either mapped or counted as skipped, with nothing lost in between. */
function checkAccounting(tables: Record<TableName, PlannedTable>): string[] {
  const discrepancies: string[] = [];

  for (const name of TABLE_NAMES) {
    const table = tables[name];
    const accounted = table.mapped + sumCounts(table.skipped);

    if (table.source + table.derived !== accounted) {
      discrepancies.push(
        `${name}: ${table.source} source + ${table.derived} derived rows, but ${accounted} are mapped or skipped`,
      );
    }
  }

  return discrepancies;
}

async function verifyRowCounts(transaction: Transaction, step: WriteStep): Promise<string[]> {
  const existing = await transaction.select({ key: step.key }).from(step.table);
  const existingKeys = new Set(existing.map((row) => String(row.key)));
  const expectedKeys = new Set(step.rows.map((row) => String(row[step.keyField])));
  const missing = [...expectedKeys].filter((key) => !existingKeys.has(key));
  const discrepancies: string[] = [];

  if (missing.length > 0) {
    discrepancies.push(
      `${step.name}: ${missing.length} of ${expectedKeys.size} expected rows are not in the destination (ids: ${listIds(missing)})`,
    );
  }

  if (existingKeys.size !== expectedKeys.size) {
    discrepancies.push(
      `${step.name}: destination holds ${existingKeys.size} rows, expected ${expectedKeys.size}`,
    );
  }

  return discrepancies;
}

async function verifyOwners(transaction: Transaction, plan: MigrationPlan): Promise<string[]> {
  const ownerRows = await transaction
    .select({ organizationId: schema.member.organizationId, userId: schema.member.userId })
    .from(schema.member)
    .where(eq(schema.member.role, "owner"));
  const ownerPairs = new Set(ownerRows.map((row) => `${row.organizationId}:${row.userId}`));
  const missing = plan.owners
    .filter((owner) => !ownerPairs.has(`${owner.organizationId}:${owner.userId}`))
    .map((owner) => owner.organizationId);

  if (missing.length === 0) {
    return [];
  }

  return [
    `member: ${missing.length} organizations have no "owner" row for their owner (organization ids: ${listIds(missing)})`,
  ];
}

async function verifyCredentials(transaction: Transaction, plan: MigrationPlan): Promise<string[]> {
  const withPassword = await transaction
    .select({ key: schema.account.id })
    .from(schema.account)
    .where(and(eq(schema.account.providerId, "credential"), isNotNull(schema.account.password)));
  const usable = new Set(withPassword.map((row) => row.key));
  const missing = plan.rows.account
    .filter((row) => row.providerId === "credential" && !usable.has(row.id as string))
    .map((row) => row.userId);

  if (missing.length === 0) {
    return [];
  }

  return [
    `account: ${missing.length} users have no credential account with a password hash (user ids: ${listIds(missing)})`,
  ];
}

async function verifyDestination(
  transaction: Transaction,
  steps: WriteStep[],
  plan: MigrationPlan,
): Promise<string[]> {
  const discrepancies = checkAccounting(plan.tables);

  for (const step of steps) {
    discrepancies.push(...(await verifyRowCounts(transaction, step)));
  }

  discrepancies.push(...(await verifyOwners(transaction, plan)));
  discrepancies.push(...(await verifyCredentials(transaction, plan)));

  return discrepancies;
}

/**
 * Writes the whole plan in one transaction, verifies it, and rolls back when `dryRun` is set.
 * Any error rolls the transaction back, so the destination is never left half migrated.
 */
async function writeDatabase(options: WriteOptions): Promise<WriteResult> {
  const { destination, plan, dryRun, batchSize, log } = options;
  const steps = createWriteSteps(plan.rows);
  const counts = {} as Record<TableName, InsertCounts>;
  let discrepancies: string[] = [];

  await assertDestinationIsNotSupabase(destination);

  try {
    await destination.transaction(async (transaction) => {
      const conflicts: string[] = [];

      for (const step of steps) {
        conflicts.push(...(await findUniqueConflicts(transaction, step)));
      }

      if (conflicts.length > 0) {
        throw new DestinationConflictError(conflicts.join("; "));
      }

      for (const step of steps) {
        counts[step.name] = await insertStep(transaction, step, batchSize);
        log(
          `${step.name}: inserted ${counts[step.name].inserted}, already present ${counts[step.name].alreadyPresent}`,
        );
      }

      discrepancies = await verifyDestination(transaction, steps, plan);

      if (dryRun) {
        throw new DryRunRollback();
      }
    });
  } catch (error) {
    if (!(error instanceof DryRunRollback)) {
      throw error;
    }
  }

  return { counts, discrepancies };
}

export { assertDestinationIsNotSupabase, checkAccounting, writeDatabase };
export type { InsertCounts, WriteOptions, WriteResult };
