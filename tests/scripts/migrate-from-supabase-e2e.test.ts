// @vitest-environment node
import { PGlite } from "@electric-sql/pglite";
import { asc, eq, sql } from "drizzle-orm";
import { beforeAll, describe, expect, it } from "vitest";
import type { Database } from "@/db/client";
import { createLocalDatabase } from "@/db/local";
import * as schema from "@/db/schema";
import { createAuth } from "@/server/auth";
import { setEmailSenderForTests } from "@/server/email";
import type { FetchObject } from "../../scripts/migrate-from-supabase/files";
import { uuidV5 } from "../../scripts/migrate-from-supabase/ids";
import { formatReport } from "../../scripts/migrate-from-supabase/report";
import type { MigrationReport } from "../../scripts/migrate-from-supabase/report";
import { runMigration } from "../../scripts/migrate-from-supabase/run";
import type { MigrationOptions } from "../../scripts/migrate-from-supabase/run";
import { openReadOnlySource } from "../../scripts/migrate-from-supabase/source";
import type { SourceReader } from "../../scripts/migrate-from-supabase/source";
import {
  ADA_PASSWORD,
  createSourceFixture,
  HAL_PASSWORD,
  JOIN_CODE_IDS,
  KEYED_FILE_PATH,
  LEGACY_FILE_ID,
  LEGACY_FILE_PATH,
  MEMBERSHIP_IDS,
  ORGANIZATION_IDS,
  SETLIST_ID,
  SETLIST_SONG_IDS,
  SONG_IDS,
  USER_IDS,
} from "./source-fixture";

type StoredObject = { body: Uint8Array; contentType: string };

const NOW = new Date("2025-07-01T00:00:00Z");
const LEGACY_FILE_BYTES = new Uint8Array([37, 80, 68, 70]);
const SETUP_TIMEOUT_MS = 60_000;

const EXPECTED_ROW_COUNTS = {
  user: 4,
  account: 5,
  organization: 2,
  member: 4,
  songs: 2,
  song_files: 2,
  setlists: 1,
  setlist_songs: 2,
  user_settings: 1,
  join_codes: 3,
};

const TABLES = {
  user: schema.user,
  account: schema.account,
  organization: schema.organization,
  member: schema.member,
  songs: schema.songs,
  song_files: schema.songFiles,
  setlists: schema.setlists,
  setlist_songs: schema.setlistSongs,
  user_settings: schema.userSettings,
  join_codes: schema.joinCodes,
};

function createFakeStorage() {
  const objects = new Map<string, StoredObject>();

  return {
    objects,
    put: async (path: string, body: Uint8Array, contentType: string) => {
      objects.set(path, { body, contentType });
    },
  };
}

const fetchObject: FetchObject = async (path) => {
  if (path === LEGACY_FILE_PATH) {
    return { status: "found", body: LEGACY_FILE_BYTES };
  }

  return { status: "missing" };
};

async function countRows(database: Database): Promise<Record<string, number>> {
  const counts: Record<string, number> = {};

  for (const [name, table] of Object.entries(TABLES)) {
    counts[name] = await database.$count(table);
  }

  return counts;
}

function emptyCounts(): Record<string, number> {
  return Object.fromEntries(Object.keys(TABLES).map((name) => [name, 0]));
}

describe("migrate-from-supabase end to end", () => {
  let source: SourceReader;
  let destination: Database;
  let storage: ReturnType<typeof createFakeStorage>;
  let report: MigrationReport;

  function migrate(target: Database, options: MigrationOptions = {}) {
    return runMigration({
      source,
      destination: target,
      storage,
      fetchObject,
      options: { now: NOW, retryDelayMs: 0, ...options },
    });
  }

  beforeAll(async () => {
    const fixture = await createSourceFixture();

    source = (await openReadOnlySource(fixture)).reader;
    destination = await createLocalDatabase("memory");
    storage = createFakeStorage();
    report = await migrate(destination);
  }, SETUP_TIMEOUT_MS);

  it("should finish ok with no discrepancies and the expected row counts", async () => {
    expect(report.failures).toEqual([]);
    expect(report.verification).toEqual({ ran: true, discrepancies: [] });
    expect(report.ok).toBe(true);
    expect(await countRows(destination)).toEqual(EXPECTED_ROW_COUNTS);
  });

  it("should report source, inserted and skipped counts per table", () => {
    const summary = Object.fromEntries(
      Object.entries(report.tables).map(([name, table]) => [
        name,
        [table.source, table.derived, table.inserted, table.alreadyPresent, table.skipped],
      ]),
    );

    expect(summary).toEqual({
      user: [6, 0, 4, 0, { deleted: 1, "no email": 1 }],
      account: [6, 1, 5, 0, { "user not migrated": 1, "unsupported provider: apple": 1 }],
      organization: [2, 0, 2, 0, {}],
      member: [5, 1, 4, 0, { "user not migrated": 1, "organization missing": 1 }],
      songs: [2, 0, 2, 0, {}],
      song_files: [
        5,
        0,
        2,
        0,
        { "entry is not an object": 1, "duplicate path": 1, "missing path": 1 },
      ],
      setlists: [1, 0, 1, 0, {}],
      setlist_songs: [3, 0, 2, 0, { "song missing": 1 }],
      user_settings: [3, 0, 1, 0, { "older duplicate": 1, "user not migrated": 1 }],
      join_codes: [4, 0, 3, 0, { "creator not migrated": 1 }],
    });
    expect(report.details).toEqual({
      bannedUserIds: [USER_IDS.hal],
      nonBcryptHashUserIds: [],
      ownerlessOrganizationIds: [],
      unknownRoles: ["editor"],
      duplicateFilePaths: [{ path: LEGACY_FILE_PATH, songId: SONG_IDS.faithfulness }],
    });
  });

  it("should migrate users with the same ids, lowercased emails and metadata names", async () => {
    const users = await destination
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        emailVerified: schema.user.emailVerified,
        image: schema.user.image,
      })
      .from(schema.user)
      .orderBy(asc(schema.user.createdAt));
    const [ada] = await destination
      .select()
      .from(schema.user)
      .where(eq(schema.user.id, USER_IDS.ada));

    expect(users).toEqual([
      {
        id: USER_IDS.ada,
        name: "Ada Owner",
        email: "ada@example.com",
        emailVerified: true,
        image: null,
      },
      { id: USER_IDS.ben, name: "ben", email: "ben@example.com", emailVerified: true, image: null },
      {
        id: USER_IDS.gia,
        name: "Gia Google",
        email: "gia@example.com",
        emailVerified: true,
        image: "https://img.example/gia.png",
      },
      {
        id: USER_IDS.hal,
        name: "Hal Hub",
        email: "hal@example.com",
        emailVerified: false,
        image: null,
      },
    ]);
    expect(ada.createdAt.toISOString()).toBe("2025-01-01T12:00:00.000Z");
  });

  it("should create credential and social accounts, including one for a password with no email identity", async () => {
    const accounts = await destination
      .select({
        userId: schema.account.userId,
        providerId: schema.account.providerId,
        accountId: schema.account.accountId,
        hasPassword: sql<boolean>`${schema.account.password} is not null`,
      })
      .from(schema.account)
      .orderBy(asc(schema.account.userId), asc(schema.account.providerId));

    expect(accounts).toEqual([
      {
        userId: USER_IDS.ada,
        providerId: "credential",
        accountId: USER_IDS.ada,
        hasPassword: true,
      },
      {
        userId: USER_IDS.ben,
        providerId: "credential",
        accountId: USER_IDS.ben,
        hasPassword: true,
      },
      {
        userId: USER_IDS.gia,
        providerId: "google",
        accountId: "google-sub-gia",
        hasPassword: false,
      },
      {
        userId: USER_IDS.hal,
        providerId: "credential",
        accountId: USER_IDS.hal,
        hasPassword: true,
      },
      { userId: USER_IDS.hal, providerId: "github", accountId: "424242", hasPassword: false },
    ]);
  });

  it("should give every organization a stable slug and an owner member", async () => {
    const organizations = await destination
      .select({
        id: schema.organization.id,
        name: schema.organization.name,
        slug: schema.organization.slug,
      })
      .from(schema.organization)
      .orderBy(asc(schema.organization.createdAt));
    const members = await destination
      .select({
        id: schema.member.id,
        organizationId: schema.member.organizationId,
        userId: schema.member.userId,
        role: schema.member.role,
      })
      .from(schema.member)
      .orderBy(asc(schema.member.userId));

    expect(organizations).toEqual([
      { id: ORGANIZATION_IDS.grace, name: "Grace Church", slug: "grace-church-11111111" },
      { id: ORGANIZATION_IDS.cafe, name: "Café Worship Team", slug: "cafe-worship-team-22222222" },
    ]);
    expect(members).toEqual([
      {
        id: uuidV5(`member:${ORGANIZATION_IDS.grace}:${USER_IDS.ada}`),
        organizationId: ORGANIZATION_IDS.grace,
        userId: USER_IDS.ada,
        role: "owner",
      },
      {
        id: MEMBERSHIP_IDS.ben,
        organizationId: ORGANIZATION_IDS.grace,
        userId: USER_IDS.ben,
        role: "member",
      },
      {
        id: MEMBERSHIP_IDS.gia,
        organizationId: ORGANIZATION_IDS.grace,
        userId: USER_IDS.gia,
        role: "member",
      },
      {
        id: MEMBERSHIP_IDS.hal,
        organizationId: ORGANIZATION_IDS.cafe,
        userId: USER_IDS.hal,
        role: "owner",
      },
    ]);
  });

  it("should explode song files into rows, dropping the duplicate path and malformed entries", async () => {
    const songs = await destination
      .select({
        id: schema.songs.id,
        artist: schema.songs.artist,
        sections: schema.songs.defaultSectionOrder,
      })
      .from(schema.songs)
      .orderBy(asc(schema.songs.createdAt));
    const files = await destination
      .select({
        id: schema.songFiles.id,
        songId: schema.songFiles.songId,
        musicalKey: schema.songFiles.musicalKey,
        name: schema.songFiles.name,
        path: schema.songFiles.path,
        contentType: schema.songFiles.contentType,
        size: schema.songFiles.size,
        position: schema.songFiles.position,
      })
      .from(schema.songFiles)
      .orderBy(asc(schema.songFiles.path));

    expect(songs).toEqual([
      {
        id: SONG_IDS.faithfulness,
        artist: "Thomas Chisholm",
        sections: [{ id: "one", type: "verse" }],
      },
      { id: SONG_IDS.doxology, artist: "", sections: null },
    ]);
    expect(files).toEqual([
      {
        id: LEGACY_FILE_ID,
        songId: SONG_IDS.faithfulness,
        musicalKey: null,
        name: "chart.pdf",
        path: LEGACY_FILE_PATH,
        contentType: "application/pdf",
        size: 1234,
        position: 0,
      },
      {
        id: uuidV5(`song-file:${KEYED_FILE_PATH}`),
        songId: SONG_IDS.faithfulness,
        musicalKey: "G",
        name: "chart in G.png",
        path: KEYED_FILE_PATH,
        contentType: "image/png",
        size: 99,
        position: 0,
      },
    ]);
  });

  it("should keep the same song twice in a setlist and skip the entry for a missing song", async () => {
    const setlists = await destination.select().from(schema.setlists);
    const entries = await destination
      .select({
        id: schema.setlistSongs.id,
        songId: schema.setlistSongs.songId,
        position: schema.setlistSongs.position,
        musicalKey: schema.setlistSongs.musicalKey,
        sectionOrder: schema.setlistSongs.sectionOrder,
      })
      .from(schema.setlistSongs)
      .orderBy(asc(schema.setlistSongs.position));

    expect(setlists).toHaveLength(1);
    expect(setlists[0]).toMatchObject({
      id: SETLIST_ID,
      organizationId: ORGANIZATION_IDS.grace,
      name: "Sunday AM",
      date: new Date("2025-06-01T15:00:00Z"),
    });
    expect(entries).toEqual([
      {
        id: SETLIST_SONG_IDS.first,
        songId: SONG_IDS.faithfulness,
        position: 0,
        musicalKey: "G",
        sectionOrder: null,
      },
      {
        id: SETLIST_SONG_IDS.second,
        songId: SONG_IDS.faithfulness,
        position: 1,
        musicalKey: "A",
        sectionOrder: [{ id: "two", type: "chorus" }],
      },
    ]);
  });

  it("should keep the newest settings row per user and only one-touch songs that exist", async () => {
    const settings = await destination.select().from(schema.userSettings);

    expect(settings).toHaveLength(1);
    expect(settings[0]).toMatchObject({
      userId: USER_IDS.ben,
      oneTouchSongs: { songIds: [SONG_IDS.faithfulness] },
      updatedAt: new Date("2025-01-20T12:00:00Z"),
    });
  });

  it("should migrate used and unused join codes and clear a redeemer who was not migrated", async () => {
    const codes = await destination
      .select({
        id: schema.joinCodes.id,
        code: schema.joinCodes.code,
        usedBy: schema.joinCodes.usedBy,
        isUsed: sql<boolean>`${schema.joinCodes.usedAt} is not null`,
      })
      .from(schema.joinCodes)
      .orderBy(asc(schema.joinCodes.createdAt));

    expect(codes).toEqual([
      { id: JOIN_CODE_IDS.unused, code: "UNUSED01", usedBy: null, isUsed: false },
      { id: JOIN_CODE_IDS.usedByBen, code: "USEDBEN1", usedBy: USER_IDS.ben, isUsed: true },
      { id: JOIN_CODE_IDS.usedByDel, code: "USEDDEL1", usedBy: null, isUsed: true },
    ]);
  });

  it("should copy each stored object under the same path and record the one missing from the source", () => {
    expect(report.files).toEqual({
      ran: true,
      total: 2,
      copied: 1,
      alreadyPresent: 0,
      missing: [KEYED_FILE_PATH],
      failed: [],
    });
    expect([...storage.objects.keys()]).toEqual([LEGACY_FILE_PATH]);
    expect(storage.objects.get(LEGACY_FILE_PATH)).toEqual({
      body: LEGACY_FILE_BYTES,
      contentType: "application/pdf",
    });
  });

  it("should sign in a migrated password user with the original password", async () => {
    const auth = createAuth(destination);
    const signedIn = await auth.api.signInEmail({
      body: { email: "ada@example.com", password: ADA_PASSWORD },
    });

    expect(signedIn.user.id).toBe(USER_IDS.ada);
    await expect(
      auth.api.signInEmail({ body: { email: "ada@example.com", password: "not-the-password" } }),
    ).rejects.toThrow();
  });

  it("should accept the password of a user who had no email identity row and hold the sign-in until the unconfirmed email is verified", async () => {
    const auth = createAuth(destination);
    const emailedTo: string[] = [];

    setEmailSenderForTests(async (email) => {
      emailedTo.push(email.to);
    });

    await expect(
      auth.api.signInEmail({ body: { email: "hal@example.com", password: HAL_PASSWORD } }),
    ).rejects.toMatchObject({ body: { code: "EMAIL_NOT_VERIFIED" } });
    await expect(
      auth.api.signInEmail({ body: { email: "hal@example.com", password: "not-the-password" } }),
    ).rejects.toMatchObject({ body: { code: "INVALID_EMAIL_OR_PASSWORD" } });
    expect(emailedTo).toEqual(["hal@example.com"]);
    setEmailSenderForTests(undefined);
  });

  it("should insert nothing new on a second run", async () => {
    const second = await migrate(destination);
    const inserted = Object.values(second.tables).map((table) => table.inserted);
    const alreadyPresent = Object.fromEntries(
      Object.entries(second.tables).map(([name, table]) => [name, table.alreadyPresent]),
    );

    expect(second.ok).toBe(true);
    expect(inserted).toEqual(inserted.map(() => 0));
    expect(alreadyPresent).toEqual(EXPECTED_ROW_COUNTS);
    expect(await countRows(destination)).toEqual(EXPECTED_ROW_COUNTS);
  });

  it("should leave the destination empty and copy no files on a dry run, while still reporting", async () => {
    const emptyDestination = await createLocalDatabase("memory");
    const objectsBefore = storage.objects.size;
    const dryRun = await migrate(emptyDestination, { dryRun: true });
    const mapped = Object.fromEntries(
      Object.entries(dryRun.tables).map(([name, table]) => [name, table.mapped]),
    );

    expect(dryRun.ok).toBe(true);
    expect(dryRun.dryRun).toBe(true);
    expect(mapped).toEqual(EXPECTED_ROW_COUNTS);
    expect(dryRun.tables.user.inserted).toBe(4);
    expect(dryRun.verification).toEqual({ ran: true, discrepancies: [] });
    expect(dryRun.files.ran).toBe(false);
    expect(storage.objects.size).toBe(objectsBefore);
    expect(await countRows(emptyDestination)).toEqual(emptyCounts());
    expect(formatReport(dryRun)).toContain("DRY RUN");
  });

  it("should migrate the database and copy no files with skipFiles", async () => {
    const otherDestination = await createLocalDatabase("memory");
    const otherStorage = createFakeStorage();
    const skipped = await runMigration({
      source,
      destination: otherDestination,
      storage: otherStorage,
      fetchObject,
      options: { now: NOW, skipFiles: true },
    });

    expect(skipped.ok).toBe(true);
    expect(skipped.files.ran).toBe(false);
    expect(otherStorage.objects.size).toBe(0);
    expect(await countRows(otherDestination)).toEqual(EXPECTED_ROW_COUNTS);
  });

  it("should copy files without a destination database with onlyFiles", async () => {
    const otherStorage = createFakeStorage();
    const filesOnly = await runMigration({
      source,
      storage: otherStorage,
      fetchObject,
      options: { now: NOW, onlyFiles: true, retryDelayMs: 0 },
    });

    expect(filesOnly.ok).toBe(true);
    expect(filesOnly.databaseRan).toBe(false);
    expect(filesOnly.files).toMatchObject({ total: 2, copied: 1, missing: [KEYED_FILE_PATH] });
    expect([...otherStorage.objects.keys()]).toEqual([LEGACY_FILE_PATH]);
  });

  it("should fail without writing when the destination already has that email under another id", async () => {
    const conflicted = await createLocalDatabase("memory");

    await conflicted.insert(schema.user).values({ name: "Early Ada", email: "ada@example.com" });

    const failed = await migrate(conflicted);

    expect(failed.ok).toBe(false);
    expect(failed.files.ran).toBe(false);
    expect(failed.failures).toHaveLength(1);
    expect(failed.failures[0]).toContain("user: 1 source rows share a email");
    expect(failed.failures[0]).toContain(USER_IDS.ada);
    expect(await countRows(conflicted)).toEqual({ ...emptyCounts(), user: 1 });
  });

  it("should flag destination rows that did not come from the migration", async () => {
    const preloaded = await createLocalDatabase("memory");

    await preloaded.insert(schema.user).values({ name: "Newcomer", email: "new@example.com" });

    const flagged = await migrate(preloaded, { skipFiles: true });

    expect(flagged.ok).toBe(false);
    expect(flagged.verification.discrepancies).toEqual([
      "user: destination holds 5 rows, expected 4",
    ]);
  });

  it("should refuse a destination that has an auth.users table", async () => {
    const supabaseLike = await createLocalDatabase("memory");

    await supabaseLike.execute(sql`CREATE SCHEMA auth`);
    await supabaseLike.execute(sql`CREATE TABLE auth.users (id uuid PRIMARY KEY)`);

    const refused = await migrate(supabaseLike);

    expect(refused.ok).toBe(false);
    expect(refused.failures[0]).toContain("looks like a Supabase database");
    expect(await countRows(supabaseLike)).toEqual(emptyCounts());
  });

  it("should never print a password hash or an email in the report", async () => {
    const hashes = await destination
      .select({ password: schema.account.password })
      .from(schema.account);
    const text = formatReport(report);

    for (const row of hashes) {
      if (row.password) {
        expect(text).not.toContain(row.password);
      }
    }

    expect(text).not.toContain("@example.com");
    expect(text).toContain("Result: OK");
  });
});

describe("openReadOnlySource", () => {
  it("should let Postgres reject any write sent through the reader", async () => {
    const database = new PGlite();

    await database.exec("CREATE TABLE probe (value integer); INSERT INTO probe VALUES (1);");

    const connection = await openReadOnlySource(database);

    await expect(connection.reader.query("SELECT value FROM probe")).resolves.toEqual([
      { value: 1 },
    ]);
    await expect(connection.reader.query("INSERT INTO probe VALUES (2)")).rejects.toThrow(
      /read-only/,
    );
    await connection.close();
    await expect(database.query("INSERT INTO probe VALUES (3)")).rejects.toThrow(/read-only/);
  });
});
