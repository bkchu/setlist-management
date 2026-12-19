import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useGetFilesWithLastingInk } from "@/api/chart-ink/get";
import { ServerFnError } from "@/lib/server-fn-error";
import { listChartInkFn, syncChartInkFn } from "@/server/functions/chart-ink";
import { clearPrototypeInk } from "./ink-device";
import { fitPoints } from "./ink-path";
import { createDevicePersistence } from "./ink-persistence";
import { createInkStore } from "./ink-store";
import type { InkStore } from "./ink-store";
import type { ChartInkStroke, InkOperation, InkPageRef, InkStroke } from "./ink-types";

/** One undoable change to a page, kept as the operations that redo it and the ones that take it back. */
interface InkChange {
  redo: InkOperation[];
  undo: InkOperation[];
}

interface PageHistory {
  past: InkChange[];
  future: InkChange[];
}

interface UseChartInkOptions {
  /** The setlist the charts were opened from; without one only ink that shows every time is in play. */
  setlistId: string | undefined;
  /** The saved chart files on screen. */
  songFileIds: string[];
  isOpen: boolean;
}

const EMPTY_HISTORY: PageHistory = { past: [], future: [] };

let sharedStore: InkStore | undefined;

/** Returns the one ink store of this browser tab, so every viewer and the background sync share an outbox. */
function getInkStore(): InkStore {
  sharedStore ??= createInkStore(createDevicePersistence(), {
    list: (input) => listChartInkFn({ data: input }),
    sync: (input) => syncChartInkFn({ data: input }),
    isRefusal: (error) =>
      error instanceof ServerFnError && (error.code === "invalid" || error.code === "forbidden"),
  });

  return sharedStore;
}

/** Starts sending ink left unsent by an earlier visit and returns the function that stops it. */
function startChartInkSync(): () => void {
  clearPrototypeInk();

  return getInkStore().start();
}

/**
 * Says which chart files carry markings that show every time.
 * A file opened in this visit is judged by what is on the device, so a mark made a second ago counts before it has synced.
 */
function useFilesWithLastingInk(songFileIds: string[]): Set<string> {
  const store = getInkStore();
  const { data: savedIds } = useGetFilesWithLastingInk({ songFileIds });

  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  return new Set(
    songFileIds.filter((songFileId) => {
      const known = store.readKnownFile(songFileId);

      return known
        ? known.some((stroke) => stroke.setlistId === undefined)
        : Boolean(savedIds?.includes(songFileId));
    }),
  );
}

/** Returns the markings that show every time on one page of a chart file, read from the device at once and refreshed from the server. */
function useLastingMarkings(songFileId: string | undefined, page: number): ChartInkStroke[] {
  const store = getInkStore();

  useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);

  useEffect(() => {
    if (songFileId) {
      void store.load([songFileId], undefined);
    }
  }, [store, songFileId]);

  return songFileId ? store.readPage({ songFileId, page }, undefined) : [];
}

/** Names a page for the undo history. */
function historyKey(page: InkPageRef): string {
  return `${page.songFileId}#${page.page}`;
}

/** Gives a chart viewer its saved ink per page, with changes kept on the device first and undo and redo that last for the visit. */
function useChartInk({ setlistId, songFileIds, isOpen }: UseChartInkOptions) {
  const store = getInkStore();
  const { status } = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  const [history, setHistory] = useState<Record<string, PageHistory>>({});
  // Two undo taps can land before React renders again, so each reads the steps from here and not from state.
  const latestHistory = useRef(history);
  const fileIdList = songFileIds.join(",");

  useEffect(() => {
    if (!isOpen || !fileIdList) {
      return undefined;
    }

    const load = () => void store.load(fileIdList.split(","), setlistId);

    load();
    window.addEventListener("online", load);

    return () => window.removeEventListener("online", load);
  }, [store, isOpen, fileIdList, setlistId]);

  /** Replaces one page's undo and redo steps. */
  const writeHistory = useCallback((page: InkPageRef, next: PageHistory) => {
    latestHistory.current = { ...latestHistory.current, [historyKey(page)]: next };
    setHistory(latestHistory.current);
  }, []);

  /** Returns the strokes to draw on a page. */
  const visibleStrokes = useCallback(
    (page: InkPageRef) => store.readPage(page, setlistId),
    [store, setlistId],
  );

  /** Applies a change and makes it the page's next undo step. */
  const record = useCallback(
    (page: InkPageRef, change: InkChange) => {
      store.apply(change.redo);
      writeHistory(page, {
        past: [...(latestHistory.current[historyKey(page)]?.past ?? []), change],
        future: [],
      });
    },
    [store, writeHistory],
  );

  /** Saves a finished stroke on a page, on the given layer. */
  const addStroke = useCallback(
    (page: InkPageRef, stroke: InkStroke, layerSetlistId: string | undefined) => {
      const points = fitPoints(stroke.points);

      if (!points) {
        return;
      }

      const saved: ChartInkStroke = {
        ...stroke,
        ...page,
        points,
        setlistId: layerSetlistId,
        drawnAt: Date.now(),
      };

      record(page, {
        redo: [{ kind: "put", stroke: saved }],
        undo: [{ kind: "remove", strokeId: saved.id }],
      });
    },
    [record],
  );

  /** Records one undoable change over several strokes whose undo puts each back as it was. */
  const changeStrokes = useCallback(
    (
      page: InkPageRef,
      strokes: ChartInkStroke[],
      toRedo: (stroke: ChartInkStroke) => InkOperation,
    ) => {
      if (strokes.length > 0) {
        record(page, {
          redo: strokes.map(toRedo),
          undo: strokes.map((stroke) => ({ kind: "put", stroke })),
        });
      }
    },
    [record],
  );

  /** Erases one stroke from a page. */
  const removeStroke = useCallback(
    (page: InkPageRef, strokeId: string) =>
      changeStrokes(
        page,
        // The eraser reports a stroke on every sample that touches it; once erased it is no longer on the page.
        visibleStrokes(page).filter((stroke) => stroke.id === strokeId),
        (stroke) => ({ kind: "remove", strokeId: stroke.id }),
      ),
    [changeStrokes, visibleStrokes],
  );

  /** Erases a page's strokes on one layer. */
  const clearPage = useCallback(
    (page: InkPageRef, layerSetlistId: string | undefined) =>
      changeStrokes(
        page,
        visibleStrokes(page).filter((stroke) => stroke.setlistId === layerSetlistId),
        (stroke) => ({ kind: "remove", strokeId: stroke.id }),
      ),
    [changeStrokes, visibleStrokes],
  );

  /** Says whether a page carries ink that belongs to this setlist. */
  const hasSetInk = useCallback(
    (page: InkPageRef) =>
      setlistId !== undefined &&
      visibleStrokes(page).some((stroke) => stroke.setlistId === setlistId),
    [visibleStrokes, setlistId],
  );

  /** Moves a page's ink for this setlist to the layer that shows every time. */
  const keepOnChart = useCallback(
    (page: InkPageRef) =>
      changeStrokes(
        page,
        visibleStrokes(page).filter(
          (stroke) => setlistId !== undefined && stroke.setlistId === setlistId,
        ),
        (stroke) => ({ kind: "put", stroke: { ...stroke, setlistId: undefined } }),
      ),
    [changeStrokes, visibleStrokes, setlistId],
  );

  /** Returns a page's undo and redo steps for this visit. */
  const readHistory = useCallback(
    (page: InkPageRef) => history[historyKey(page)] ?? EMPTY_HISTORY,
    [history],
  );

  /** Takes back a page's latest change by issuing the operations that reverse it. */
  const undo = useCallback(
    (page: InkPageRef) => {
      const { past, future } = latestHistory.current[historyKey(page)] ?? EMPTY_HISTORY;
      const change = past[past.length - 1];

      if (change) {
        store.apply(change.undo);
        writeHistory(page, { past: past.slice(0, -1), future: [change, ...future] });
      }
    },
    [store, writeHistory],
  );

  /** Applies again the change that was last undone on a page. */
  const redo = useCallback(
    (page: InkPageRef) => {
      const { past, future } = latestHistory.current[historyKey(page)] ?? EMPTY_HISTORY;
      const [change, ...rest] = future;

      if (change) {
        store.apply(change.redo);
        writeHistory(page, { past: [...past, change], future: rest });
      }
    },
    [store, writeHistory],
  );

  return {
    status,
    visibleStrokes,
    addStroke,
    removeStroke,
    clearPage,
    hasSetInk,
    keepOnChart,
    canUndo: (page: InkPageRef) => readHistory(page).past.length > 0,
    canRedo: (page: InkPageRef) => readHistory(page).future.length > 0,
    undo,
    redo,
  };
}

export { startChartInkSync, useChartInk, useFilesWithLastingInk, useLastingMarkings };
