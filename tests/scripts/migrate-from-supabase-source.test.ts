// @vitest-environment node
import { EventEmitter } from "node:events";
import type { PGlite } from "@electric-sql/pglite";
import { beforeAll, describe, expect, it } from "vitest";
import { createLocalDatabase } from "@/db/local";
import * as schema from "@/db/schema";
import type { FetchObject } from "../../scripts/migrate-from-supabase/files";
import { runMigration } from "../../scripts/migrate-from-supabase/run";
import { openPgSource, openReadOnlySource } from "../../scripts/migrate-from-supabase/source";
import type { PgSourceClient } from "../../scripts/migrate-from-supabase/source";
import { createSourceFixture, LEGACY_FILE_PATH } from "./source-fixture";

const NOW = new Date("2025-07-01T00:00:00Z");
const SETUP_TIMEOUT_MS = 60_000;

function createFakePgClient({ failOn }: { failOn?: string } = {}) {
  const emitter = new EventEmitter();
  const calls: string[] = [];
  const client: PgSourceClient = {
    connect: async () => {
      calls.push(`connect (error listeners: ${emitter.listenerCount("error")})`);
    },
    query: async (text) => {
      calls.push(text);

      if (failOn && text.startsWith(failOn)) {
        throw new Error(`${failOn} failed`);
      }

      return { rows: [{ value: 1 }] };
    },
    end: async () => {
      calls.push("end");
    },
    on: (event, listener) => emitter.on(event, listener),
  };

  return { client, calls, emitter };
}

describe("openPgSource", () => {
  it("should listen for connection errors before connecting, then open a read-only snapshot", async () => {
    const { client, calls } = createFakePgClient();
    const connection = await openPgSource(client);

    await expect(connection.reader.query("SELECT 1")).resolves.toEqual([{ value: 1 }]);
    expect(calls).toEqual([
      "connect (error listeners: 1)",
      "SET default_transaction_read_only = on",
      "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY",
      "SELECT 1",
    ]);
  });

  it("should hand a late socket error to the listener instead of throwing", async () => {
    const { client, emitter } = createFakePgClient();
    const seen: string[] = [];

    await openPgSource(client, (error) => seen.push(error.message));

    expect(() =>
      emitter.emit("error", new Error("Connection terminated unexpectedly")),
    ).not.toThrow();
    expect(seen).toEqual(["Connection terminated unexpectedly"]);
  });

  it("should survive a late socket error when no listener was given", async () => {
    const { client, emitter } = createFakePgClient();

    await openPgSource(client);

    expect(() => emitter.emit("error", new Error("read ECONNRESET"))).not.toThrow();
  });

  it("should roll back and disconnect once however often it is closed", async () => {
    const { client, calls } = createFakePgClient();
    const connection = await openPgSource(client);

    await Promise.all([connection.close(), connection.close()]);
    await connection.close();

    expect(calls.slice(-2)).toEqual(["ROLLBACK", "end"]);
    expect(calls.filter((call) => call === "ROLLBACK" || call === "end")).toHaveLength(2);
  });

  it("should still disconnect when the rollback fails on a dropped connection", async () => {
    const { client, calls } = createFakePgClient({ failOn: "ROLLBACK" });
    const connection = await openPgSource(client);

    await expect(connection.close()).rejects.toThrow("ROLLBACK failed");
    expect(calls.at(-1)).toBe("end");
  });

  it("should disconnect when the read-only snapshot cannot be opened", async () => {
    const { client, calls } = createFakePgClient({ failOn: "BEGIN" });

    await expect(openPgSource(client)).rejects.toThrow("BEGIN failed");
    expect(calls.at(-1)).toBe("end");
  });
});

describe("runMigration source lifecycle", () => {
  let fixture: PGlite;

  function createFakeStorage(events: string[]) {
    return {
      put: async (path: string) => {
        events.push(`put ${path}`);
      },
    };
  }

  function createFetcher(events: string[]): FetchObject {
    return async (path) => {
      events.push(`fetch ${path}`);

      return path === LEGACY_FILE_PATH
        ? { status: "found", body: new Uint8Array([37, 80, 68, 70]) }
        : { status: "missing" };
    };
  }

  beforeAll(async () => {
    fixture = await createSourceFixture();
  }, SETUP_TIMEOUT_MS);

  it("should close the source after reading it and before writing or copying anything", async () => {
    const connection = await openReadOnlySource(fixture);
    const destination = await createLocalDatabase("memory");
    const events: string[] = [];
    const report = await runMigration({
      source: {
        query: (text) => {
          events.push(events.includes("close") ? "read after close" : "read");

          return connection.reader.query(text);
        },
      },
      closeSource: async () => {
        events.push(`close (destination users: ${await destination.$count(schema.user)})`);
        await connection.close();
        events.push("close");
      },
      destination,
      storage: createFakeStorage(events),
      fetchObject: createFetcher(events),
      options: { now: NOW, retryDelayMs: 0 },
    });
    const firstClose = events.findIndex((event) => event.startsWith("close"));

    expect(report.ok).toBe(true);
    expect(await destination.$count(schema.user)).toBe(4);
    expect(events).not.toContain("read after close");
    expect(events.slice(0, firstClose).every((event) => event === "read")).toBe(true);
    expect(events.slice(firstClose, firstClose + 2)).toEqual([
      "close (destination users: 0)",
      "close",
    ]);
    expect(events.slice(firstClose + 2)).toContain(`put ${LEGACY_FILE_PATH}`);
    expect(events.filter((event) => event === "close")).toHaveLength(1);
    await expect(fixture.query("DELETE FROM auth.users")).rejects.toThrow(/read-only/);
  });

  it("should stay ok and say so in the log when closing the source fails", async () => {
    const connection = await openReadOnlySource(fixture);
    const destination = await createLocalDatabase("memory");
    const messages: string[] = [];
    const report = await runMigration({
      source: connection.reader,
      closeSource: async () => {
        throw new Error("Connection terminated unexpectedly");
      },
      destination,
      options: { now: NOW, skipFiles: true },
      log: (message) => messages.push(message),
    });

    expect(report.ok).toBe(true);
    expect(report.failures).toEqual([]);
    expect(await destination.$count(schema.user)).toBe(4);
    expect(messages).toContain(
      "source: closing the connection failed (ignored): Connection terminated unexpectedly",
    );
  });

  it("should close the source and write nothing when reading it fails", async () => {
    const destination = await createLocalDatabase("memory");
    let closed = 0;

    await expect(
      runMigration({
        source: {
          query: async () => {
            throw new Error('relation "auth.users" does not exist');
          },
        },
        closeSource: async () => {
          closed += 1;
        },
        destination,
        options: { now: NOW, skipFiles: true },
      }),
    ).rejects.toThrow('relation "auth.users" does not exist');
    expect(closed).toBe(1);
    expect(await destination.$count(schema.user)).toBe(0);
  });
});
