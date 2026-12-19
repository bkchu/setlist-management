import type { InkPersistence } from "./ink-store";
import type { ChartInkStroke, InkOperation } from "./ink-types";

type StoredOperation = { strokeId: string; operation: InkOperation };

const DATABASE_NAME = "chart-ink";
const DATABASE_VERSION = 1;
const OUTBOX = "outbox";
const STROKES = "strokes";
const BY_FILE = "songFileId";

/** Opens this device's ink database, creating its two stores the first time. */
function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);

    request.onupgradeneeded = () => {
      request.result.createObjectStore(OUTBOX, { keyPath: "strokeId" });
      request.result.createObjectStore(STROKES, { keyPath: "id" }).createIndex(BY_FILE, BY_FILE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

/** Keeps ink in memory only, for a browser without IndexedDB; ink still syncs but does not survive a reload there. */
function createMemoryPersistence(): InkPersistence {
  return {
    loadOutbox: async () => [],
    writeOutbox: async () => {},
    loadStrokes: async () => [],
    writeStrokes: async () => {},
  };
}

/**
 * Keeps the outbox and the last strokes seen from the server in IndexedDB.
 * Each stroke is its own record, so saving one never rewrites the others.
 */
function createDevicePersistence(): InkPersistence {
  if (typeof indexedDB === "undefined") {
    return createMemoryPersistence();
  }

  let opening: Promise<IDBDatabase> | undefined;

  /** Runs work in one transaction on one store and resolves with its value once the transaction has committed. */
  const transact = async <Result>(
    storeName: string,
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => Result,
  ): Promise<Result> => {
    opening ??= openDatabase();

    const database = await opening;

    return new Promise<Result>((resolve, reject) => {
      const transaction = database.transaction(storeName, mode);
      const result = work(transaction.objectStore(storeName));

      transaction.oncomplete = () => resolve(result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  };

  return {
    loadOutbox: async () => {
      const request = await transact(OUTBOX, "readonly", (store) => store.getAll());

      return (request.result as StoredOperation[]).map((stored) => stored.operation);
    },
    writeOutbox: async (saved, removedStrokeIds) => {
      await transact(OUTBOX, "readwrite", (store) => {
        removedStrokeIds.forEach((strokeId) => store.delete(strokeId));
        saved.forEach((operation) => {
          const strokeId = operation.kind === "put" ? operation.stroke.id : operation.strokeId;

          store.put({ strokeId, operation } satisfies StoredOperation);
        });
      });
    },
    loadStrokes: async (songFileIds) => {
      const requests = await transact(STROKES, "readonly", (store) =>
        songFileIds.map((songFileId) => store.index(BY_FILE).getAll(songFileId)),
      );

      return requests.flatMap((request) => request.result as ChartInkStroke[]);
    },
    writeStrokes: async (saved, removedStrokeIds) => {
      await transact(STROKES, "readwrite", (store) => {
        removedStrokeIds.forEach((strokeId) => store.delete(strokeId));
        saved.forEach((stroke) => store.put(stroke));
      });
    },
  };
}

export { createDevicePersistence, createMemoryPersistence };
