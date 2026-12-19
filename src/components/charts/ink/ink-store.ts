import type { ChartInkStroke, InkOperation, InkPageRef, InkSyncStatus } from "./ink-types";

/** Where pending operations and the last strokes seen from the server are kept on the device. */
interface InkPersistence {
  loadOutbox: () => Promise<InkOperation[]>;
  writeOutbox: (saved: InkOperation[], removedStrokeIds: string[]) => Promise<void>;
  loadStrokes: (songFileIds: string[]) => Promise<ChartInkStroke[]>;
  writeStrokes: (saved: ChartInkStroke[], removedStrokeIds: string[]) => Promise<void>;
}

/** The server calls the store makes. */
interface InkTransport {
  list: (input: { songFileIds: string[]; setlistId?: string }) => Promise<ChartInkStroke[]>;
  sync: (input: {
    puts: ChartInkStroke[];
    removes: string[];
  }) => Promise<{ skippedStrokeIds: string[] }>;
  /** Says the server refused the call for good, so sending it again cannot work. */
  isRefusal: (error: unknown) => boolean;
}

interface InkSnapshot {
  status: InkSyncStatus;
  revision: number;
}

interface InkStore {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => InkSnapshot;
  readPage: (page: InkPageRef, setlistId: string | undefined) => ChartInkStroke[];
  /** Returns a file's strokes with unsent changes applied, or undefined when this visit has not opened the file. */
  readKnownFile: (songFileId: string) => ChartInkStroke[] | undefined;
  apply: (operations: InkOperation[]) => void;
  load: (songFileIds: string[], setlistId: string | undefined) => Promise<void>;
  start: () => () => void;
}

const FLUSH_DEBOUNCE_MS = 800;
const FIRST_RETRY_MS = 2000;
const MAX_RETRY_MS = 60_000;
const MAX_OPERATIONS_PER_CALL = 100;
// Keeps one call's body far below the few megabytes a serverless function accepts.
const MAX_POINTS_PER_CALL = 20_000;

/** Returns the id of the stroke an operation is about. */
function strokeIdOf(operation: InkOperation): string {
  return operation.kind === "put" ? operation.stroke.id : operation.strokeId;
}

/** Returns one file's strokes with the operations applied: removes drop a stroke, puts replace it in place or add it at the end. */
function applyToFile(
  strokes: ChartInkStroke[],
  operations: Iterable<InkOperation>,
  songFileId: string,
): ChartInkStroke[] {
  const latest = new Map<string, ChartInkStroke | undefined>();

  for (const operation of operations) {
    if (operation.kind === "remove") {
      latest.set(operation.strokeId, undefined);
    } else if (operation.stroke.songFileId === songFileId) {
      latest.set(operation.stroke.id, operation.stroke);
    }
  }

  const knownIds = new Set(strokes.map((stroke) => stroke.id));
  const kept = strokes.flatMap((stroke) =>
    latest.has(stroke.id) ? (latest.get(stroke.id) ?? []) : stroke,
  );
  const added = [...latest.values()].filter(
    (stroke): stroke is ChartInkStroke => stroke !== undefined && !knownIds.has(stroke.id),
  );

  return [...kept, ...added];
}

/**
 * Keeps chart ink on the device first and syncs it after.
 * What a page shows is the last strokes seen from the server with the outbox applied on top; the outbox holds one operation per stroke id and every operation is safe to send twice.
 */
function createInkStore(persistence: InkPersistence, transport: InkTransport): InkStore {
  const outbox = new Map<string, InkOperation>();
  const savedByFile = new Map<string, ChartInkStroke[]>();
  const filesReadFromDevice = new Set<string>();
  const views = new Map<string, ChartInkStroke[]>();
  const listeners = new Set<() => void>();
  const syncedDuringLoads = new Set<InkOperation[]>();
  let snapshot: InkSnapshot = { status: "saved", revision: 0 };
  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let failedAttempts = 0;
  let isSending = false;

  /** Logs a failed device write; the ink is still in memory and still syncs. */
  const reportStorageFailure = (error: unknown) => {
    console.error("Could not write chart ink to this device", error);
  };

  /** Tells subscribers something changed, optionally moving to a new sync status. */
  const publish = (status: InkSyncStatus = snapshot.status) => {
    views.clear();
    snapshot = { status, revision: snapshot.revision + 1 };
    listeners.forEach((listener) => listener());
  };

  /** Returns every known stroke of a file with the outbox applied. */
  const readFile = (songFileId: string): ChartInkStroke[] => {
    const cached = views.get(songFileId);

    if (cached) {
      return cached;
    }

    const strokes = applyToFile(
      savedByFile.get(songFileId) ?? [],
      outbox.values(),
      songFileId,
    ).sort((left, right) => (left.drawnAt ?? 0) - (right.drawnAt ?? 0));

    views.set(songFileId, strokes);

    return strokes;
  };

  /** Returns the strokes to draw on one page: the ink that shows every time plus the given setlist's own. */
  const readPage = (page: InkPageRef, setlistId: string | undefined): ChartInkStroke[] => {
    const viewKey = `${page.songFileId}#${page.page}#${setlistId ?? ""}`;
    const cached = views.get(viewKey);

    if (cached) {
      return cached;
    }

    const strokes = readFile(page.songFileId).filter(
      (stroke) =>
        stroke.page === page.page &&
        (stroke.setlistId === undefined || stroke.setlistId === setlistId),
    );

    views.set(viewKey, strokes);

    return strokes;
  };

  /** Picks the oldest pending operations that fit in one call. */
  const takeBatch = (): InkOperation[] => {
    const batch: InkOperation[] = [];
    let pointCount = 0;

    for (const operation of outbox.values()) {
      pointCount += operation.kind === "put" ? operation.stroke.points.length : 0;

      if (
        batch.length > 0 &&
        (pointCount > MAX_POINTS_PER_CALL || batch.length >= MAX_OPERATIONS_PER_CALL)
      ) {
        break;
      }

      batch.push(operation);
    }

    return batch;
  };

  /** Sends a batch and returns the ids of the strokes the server will never store. A refused batch is sent again one operation at a time, so one bad stroke cannot hold the rest back. */
  const send = async (batch: InkOperation[]): Promise<string[]> => {
    try {
      const result = await transport.sync({
        puts: batch.flatMap((operation) => (operation.kind === "put" ? operation.stroke : [])),
        removes: batch.flatMap((operation) =>
          operation.kind === "remove" ? operation.strokeId : [],
        ),
      });

      return result.skippedStrokeIds;
    } catch (error) {
      if (!transport.isRefusal(error)) {
        throw error;
      }

      if (batch.length === 1) {
        console.error("The server refused a chart ink change, so it was dropped", error);

        return batch.map(strokeIdOf);
      }

      const dropped: string[] = [];

      for (const operation of batch) {
        dropped.push(...(await send([operation])));
      }

      return dropped;
    }
  };

  /** Moves a sent batch out of the outbox and into the strokes known to be on the server. */
  const settle = (batch: InkOperation[], droppedIds: Set<string>) => {
    const settled = batch.map(
      (operation): InkOperation =>
        droppedIds.has(strokeIdOf(operation))
          ? { kind: "remove", strokeId: strokeIdOf(operation) }
          : operation,
    );
    // An operation replaced while it was in flight stays, because the newer one has not been sent.
    const sentIds = batch
      .filter((operation) => outbox.get(strokeIdOf(operation)) === operation)
      .map(strokeIdOf);

    const touchedFileIds = settled.flatMap((operation) =>
      operation.kind === "put" ? operation.stroke.songFileId : [],
    );

    sentIds.forEach((strokeId) => outbox.delete(strokeId));
    new Set([...savedByFile.keys(), ...touchedFileIds]).forEach((songFileId) => {
      savedByFile.set(
        songFileId,
        applyToFile(savedByFile.get(songFileId) ?? [], settled, songFileId),
      );
    });
    syncedDuringLoads.forEach((operations) => operations.push(...settled));
    persistence.writeOutbox([], sentIds).catch(reportStorageFailure);
    persistence
      .writeStrokes(
        settled.flatMap((operation) => (operation.kind === "put" ? operation.stroke : [])),
        settled.flatMap((operation) => (operation.kind === "remove" ? operation.strokeId : [])),
      )
      .catch(reportStorageFailure);
  };

  /** Sets the one timer that sends the outbox, replacing any earlier one. */
  const scheduleFlush = (delay: number) => {
    clearTimeout(flushTimer);
    flushTimer = setTimeout(() => void flush(), delay);
  };

  /** Sends one batch and sets the status from the outcome; a failure keeps the operations and retries with a growing wait. */
  const flush = async (): Promise<void> => {
    if (isSending || outbox.size === 0) {
      return;
    }

    if (!navigator.onLine) {
      publish("unsaved");

      return;
    }

    isSending = true;

    const batch = takeBatch();

    try {
      settle(batch, new Set(await send(batch)));
      failedAttempts = 0;
    } catch {
      failedAttempts += 1;
    }

    isSending = false;

    if (outbox.size === 0) {
      publish("saved");
    } else if (failedAttempts > 0) {
      publish("unsaved");
      scheduleFlush(Math.min(MAX_RETRY_MS, FIRST_RETRY_MS * 2 ** (failedAttempts - 1)));
    } else {
      publish("saving");
      scheduleFlush(0);
    }
  };

  /** Records changes on the device at once and schedules them to be sent; a later operation for a stroke replaces an earlier one. */
  const apply = (operations: InkOperation[]) => {
    if (operations.length === 0) {
      return;
    }

    // Copies, so an operation applied again by undo or redo is never mistaken for the one still in flight.
    const copies = operations.map((operation) => ({ ...operation }));

    copies.forEach((operation) => {
      outbox.delete(strokeIdOf(operation));
      outbox.set(strokeIdOf(operation), operation);
    });
    persistence.writeOutbox(copies, []).catch(reportStorageFailure);
    publish(snapshot.status === "unsaved" || !navigator.onLine ? "unsaved" : "saving");
    scheduleFlush(FLUSH_DEBOUNCE_MS);
  };

  /** Shows the strokes this device remembers for the files, then replaces them with the server's when it answers. */
  const load = async (songFileIds: string[], setlistId: string | undefined): Promise<void> => {
    const syncedMeanwhile: InkOperation[] = [];
    const unread = songFileIds.filter((songFileId) => !filesReadFromDevice.has(songFileId));

    syncedDuringLoads.add(syncedMeanwhile);

    try {
      if (unread.length > 0) {
        const remembered = await persistence.loadStrokes(unread).catch((): ChartInkStroke[] => []);

        unread
          .filter((songFileId) => !filesReadFromDevice.has(songFileId))
          .forEach((songFileId) => {
            filesReadFromDevice.add(songFileId);
            savedByFile.set(
              songFileId,
              applyToFile(
                remembered.filter((stroke) => stroke.songFileId === songFileId),
                syncedMeanwhile,
                songFileId,
              ),
            );
          });
        publish();
      }

      const fetched = await transport.list({ songFileIds, setlistId });
      const isListed = (stroke: ChartInkStroke) =>
        stroke.setlistId === undefined || stroke.setlistId === setlistId;
      const kept: ChartInkStroke[] = [];
      const goneIds: string[] = [];

      songFileIds.forEach((songFileId) => {
        const previous = savedByFile.get(songFileId) ?? [];
        // The answer can predate a sync that finished while it was on its way, so those operations go back on top.
        const current = applyToFile(
          [
            ...previous.filter((stroke) => !isListed(stroke)),
            ...fetched.filter((stroke) => stroke.songFileId === songFileId),
          ],
          syncedMeanwhile,
          songFileId,
        );
        const currentIds = new Set(current.map((stroke) => stroke.id));

        savedByFile.set(songFileId, current);
        kept.push(...current.filter(isListed));
        goneIds.push(
          ...previous.filter((stroke) => !currentIds.has(stroke.id)).map((stroke) => stroke.id),
        );
      });
      persistence.writeStrokes(kept, goneIds).catch(reportStorageFailure);
      publish();
    } catch {
      // Offline or a failed request: the strokes remembered on this device stay on screen.
    } finally {
      syncedDuringLoads.delete(syncedMeanwhile);
    }
  };

  /** Reads the outbox a previous visit left, sends it, and sends again whenever the browser comes back online. */
  const start = () => {
    const handleOnline = () => void flush();
    const handleOffline = () => {
      if (outbox.size > 0) {
        publish("unsaved");
      }
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);
    persistence
      .loadOutbox()
      .then((operations) => {
        // A change made while the outbox was being read is newer than what was stored.
        operations
          .filter((operation) => !outbox.has(strokeIdOf(operation)))
          .forEach((operation) => outbox.set(strokeIdOf(operation), operation));

        if (outbox.size > 0) {
          publish(navigator.onLine ? "saving" : "unsaved");
          void flush();
        }
      })
      .catch(reportStorageFailure);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
      clearTimeout(flushTimer);
    };
  };

  return {
    subscribe: (listener) => {
      listeners.add(listener);

      return () => listeners.delete(listener);
    },
    getSnapshot: () => snapshot,
    readPage,
    readKnownFile: (songFileId) =>
      filesReadFromDevice.has(songFileId) ? readFile(songFileId) : undefined,
    apply,
    load,
    start,
  };
}

export { createInkStore };
export type { InkPersistence, InkSnapshot, InkStore, InkTransport };
