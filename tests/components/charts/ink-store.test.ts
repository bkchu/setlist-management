import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createInkStore } from "@/components/charts/ink/ink-store";
import type { InkPersistence, InkStore, InkTransport } from "@/components/charts/ink/ink-store";
import type { ChartInkStroke, InkOperation } from "@/components/charts/ink/ink-types";

const FILE = "file-1";
const PAGE = { songFileId: FILE, page: 1 };
const SUNDAY = "setlist-sunday";

/** A stand-in for the device: what it holds survives from one store to the next, the way a reload does. */
function createDevice() {
  const outbox = new Map<string, InkOperation>();
  const strokes = new Map<string, ChartInkStroke>();
  const persistence: InkPersistence = {
    loadOutbox: async () => [...outbox.values()],
    writeOutbox: async (saved, removedStrokeIds) => {
      removedStrokeIds.forEach((strokeId) => outbox.delete(strokeId));
      saved.forEach((operation) =>
        outbox.set(operation.kind === "put" ? operation.stroke.id : operation.strokeId, operation),
      );
    },
    loadStrokes: async (songFileIds) =>
      [...strokes.values()].filter((stroke) => songFileIds.includes(stroke.songFileId)),
    writeStrokes: async (saved, removedStrokeIds) => {
      removedStrokeIds.forEach((strokeId) => strokes.delete(strokeId));
      saved.forEach((stroke) => strokes.set(stroke.id, stroke));
    },
  };

  return { persistence, outbox, strokes };
}

/** A stand-in for the server that stores strokes by id and can be taken down. */
function createServer() {
  const rows = new Map<string, ChartInkStroke>();
  const state = { isDown: false, refusedIds: new Set<string>(), goneFileIds: new Set<string>() };
  const refusal = new Error("refused");
  const transport: InkTransport = {
    list: vi.fn<InkTransport["list"]>(async ({ songFileIds, setlistId }) => {
      if (state.isDown) {
        throw new Error("network");
      }

      return [...rows.values()].filter(
        (stroke) =>
          songFileIds.includes(stroke.songFileId) &&
          (stroke.setlistId === undefined || stroke.setlistId === setlistId),
      );
    }),
    sync: vi.fn<InkTransport["sync"]>(async ({ puts, removes }) => {
      if (state.isDown) {
        throw new Error("network");
      }

      if (puts.some((stroke) => state.refusedIds.has(stroke.id))) {
        throw refusal;
      }

      const skippedStrokeIds = puts
        .filter((stroke) => state.goneFileIds.has(stroke.songFileId))
        .map((stroke) => stroke.id);

      puts
        .filter((stroke) => !skippedStrokeIds.includes(stroke.id))
        .forEach((stroke) => rows.set(stroke.id, stroke));
      removes.forEach((strokeId) => rows.delete(strokeId));

      return { skippedStrokeIds };
    }),
    isRefusal: (error) => error === refusal,
  };

  return { transport, rows, state };
}

function createStroke(strokeId: string, overrides: Partial<ChartInkStroke> = {}): ChartInkStroke {
  return {
    id: strokeId,
    songFileId: FILE,
    page: 1,
    tool: "pen",
    color: "#d92d20",
    size: 4.5,
    opacity: 1,
    hasPressure: false,
    points: [[1, 2, 0.5]],
    ...overrides,
  };
}

function put(stroke: ChartInkStroke): InkOperation {
  return { kind: "put", stroke };
}

function idsOn(store: InkStore, setlistId?: string): string[] {
  return store.readPage(PAGE, setlistId).map((stroke) => stroke.id);
}

describe("ink store", () => {
  let device: ReturnType<typeof createDevice>;
  let server: ReturnType<typeof createServer>;
  let isOnline: boolean;
  let stop: () => void;

  async function settle(milliseconds = 1000): Promise<void> {
    await vi.advanceTimersByTimeAsync(milliseconds);
  }

  /** Starts a store and waits until it has read the outbox the device held, as a page does while it loads. */
  async function startStore(): Promise<InkStore> {
    const store = createInkStore(device.persistence, server.transport);

    stop = store.start();
    await settle(0);

    return store;
  }

  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(console, "error").mockImplementation(() => {});
    isOnline = true;
    vi.spyOn(navigator, "onLine", "get").mockImplementation(() => isOnline);
    device = createDevice();
    server = createServer();
    stop = () => {};
  });

  afterEach(() => {
    stop();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("should send a change made before the stored outbox was read, along with what was stored", async () => {
    device.outbox.set("stored", put(createStroke("stored")));

    const store = createInkStore(device.persistence, server.transport);

    stop = store.start();
    store.apply([put(createStroke("fresh"))]);
    await settle();

    expect([...server.rows.keys()].sort()).toEqual(["fresh", "stored"]);
    expect(store.getSnapshot().status).toBe("saved");
  });

  it("should show a stroke at once, keep it on the device, then save it to the server", async () => {
    const store = await startStore();

    store.apply([put(createStroke("a"))]);

    expect(idsOn(store)).toEqual(["a"]);
    expect(store.getSnapshot().status).toBe("saving");
    expect([...device.outbox.keys()]).toEqual(["a"]);

    await settle();

    expect([...server.rows.keys()]).toEqual(["a"]);
    expect(store.getSnapshot().status).toBe("saved");
    expect(device.outbox.size).toBe(0);
    expect(idsOn(store)).toEqual(["a"]);
  });

  it("should send several quick changes in one call", async () => {
    const store = await startStore();

    store.apply([put(createStroke("a"))]);
    await settle(300);
    store.apply([put(createStroke("b"))]);
    await settle(300);
    store.apply([{ kind: "remove", strokeId: "a" }]);
    await settle();

    expect(server.transport.sync).toHaveBeenCalledTimes(1);
    expect([...server.rows.keys()]).toEqual(["b"]);
  });

  it("should keep ink through a reload while offline and save it once the browser is back online", async () => {
    isOnline = false;

    const beforeReload = await startStore();

    beforeReload.apply([put(createStroke("a"))]);
    await settle();

    expect(beforeReload.getSnapshot().status).toBe("unsaved");
    expect(server.transport.sync).not.toHaveBeenCalled();
    stop();

    const afterReload = await startStore();

    expect(idsOn(afterReload)).toEqual(["a"]);
    expect(afterReload.getSnapshot().status).toBe("unsaved");

    isOnline = true;
    window.dispatchEvent(new Event("online"));
    await settle(0);

    expect([...server.rows.keys()]).toEqual(["a"]);
    expect(afterReload.getSnapshot().status).toBe("saved");
    expect(device.outbox.size).toBe(0);
  });

  it("should report unsaved after a failed attempt, keep the changes and retry until they are saved", async () => {
    const store = await startStore();

    server.state.isDown = true;
    store.apply([put(createStroke("a"))]);
    await settle();

    expect(store.getSnapshot().status).toBe("unsaved");
    expect([...device.outbox.keys()]).toEqual(["a"]);

    store.apply([put(createStroke("b"))]);

    expect(store.getSnapshot().status).toBe("unsaved");

    await settle(10_000);
    server.state.isDown = false;
    await settle(60_000);

    expect([...server.rows.keys()].sort()).toEqual(["a", "b"]);
    expect(store.getSnapshot().status).toBe("saved");
  });

  it("should wait longer between attempts while the server keeps failing", async () => {
    const store = await startStore();

    server.state.isDown = true;
    store.apply([put(createStroke("a"))]);
    await settle(800 + 2000 + 4000 + 8000);

    expect(server.transport.sync).toHaveBeenCalledTimes(4);

    await settle(15_000);

    expect(server.transport.sync).toHaveBeenCalledTimes(4);
  });

  it("should send only the latest operation for a stroke", async () => {
    const store = await startStore();
    const stroke = createStroke("a", { setlistId: SUNDAY });

    store.apply([put(stroke)]);
    store.apply([put({ ...stroke, setlistId: undefined })]);
    await settle();

    expect(server.transport.sync).toHaveBeenCalledTimes(1);
    expect(server.rows.get("a")?.setlistId).toBeUndefined();

    store.apply([{ kind: "remove", strokeId: "a" }]);
    store.apply([put(stroke)]);
    await settle();

    expect(server.rows.get("a")?.setlistId).toBe(SUNDAY);
    expect(idsOn(store, SUNDAY)).toEqual(["a"]);
  });

  it("should keep a change made while an earlier one for the same stroke is being sent", async () => {
    const store = await startStore();
    let release = () => {};

    vi.mocked(server.transport.sync).mockImplementationOnce(
      ({ puts }) =>
        new Promise((resolve) => {
          release = () => {
            puts.forEach((stroke) => server.rows.set(stroke.id, stroke));
            resolve({ skippedStrokeIds: [] });
          };
        }),
    );
    store.apply([put(createStroke("a"))]);
    await settle();
    store.apply([{ kind: "remove", strokeId: "a" }]);

    expect(idsOn(store)).toEqual([]);

    release();
    await settle();

    expect(idsOn(store)).toEqual([]);
    expect(server.transport.sync).toHaveBeenLastCalledWith({ puts: [], removes: ["a"] });
    expect(server.rows.size).toBe(0);
    expect(device.outbox.size).toBe(0);
    expect(store.getSnapshot().status).toBe("saved");
  });

  it("should show server strokes with unsent changes on top when a viewer opens", async () => {
    server.rows.set("theirs", createStroke("theirs"));
    server.rows.set("erased", createStroke("erased"));
    server.rows.set("sunday", createStroke("sunday", { setlistId: SUNDAY }));
    server.rows.set("easter", createStroke("easter", { setlistId: "setlist-easter" }));
    server.rows.set("page-two", createStroke("page-two", { page: 2 }));
    server.state.isDown = true;

    const store = await startStore();

    store.apply([put(createStroke("mine")), { kind: "remove", strokeId: "erased" }]);
    server.state.isDown = false;
    await store.load([FILE], SUNDAY);

    expect(idsOn(store, SUNDAY)).toEqual(["theirs", "sunday", "mine"]);
    expect(idsOn(store)).toEqual(["theirs", "mine"]);
    expect(store.readPage({ songFileId: FILE, page: 2 }, SUNDAY).map((stroke) => stroke.id)).toEqual(
      ["page-two"],
    );
  });

  it("should show the strokes last seen from the server when a viewer opens offline", async () => {
    server.rows.set("theirs", createStroke("theirs"));

    const online = await startStore();

    await online.load([FILE], undefined);
    stop();
    server.state.isDown = true;

    const offline = await startStore();

    await offline.load([FILE], undefined);

    expect(idsOn(offline)).toEqual(["theirs"]);
  });

  it("should pick up strokes drawn on another device when the viewer opens again", async () => {
    const store = await startStore();

    await store.load([FILE], undefined);
    server.rows.set("theirs", createStroke("theirs"));

    expect(idsOn(store)).toEqual([]);

    await store.load([FILE], undefined);

    expect(idsOn(store)).toEqual(["theirs"]);

    server.rows.delete("theirs");
    await store.load([FILE], undefined);

    expect(idsOn(store)).toEqual([]);
    expect(device.strokes.size).toBe(0);
  });

  it("should keep a stroke that was saved while an older list of strokes was still on its way", async () => {
    const store = await startStore();
    let deliver = () => {};

    vi.mocked(server.transport.list).mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          deliver = () => resolve([]);
        }),
    );

    const loading = store.load([FILE], undefined);

    await settle(0);
    store.apply([put(createStroke("a"))]);
    await settle();

    expect(store.getSnapshot().status).toBe("saved");

    deliver();
    await loading;

    expect(idsOn(store)).toEqual(["a"]);
    expect([...device.strokes.keys()]).toEqual(["a"]);
  });

  it("should drop a stroke whose chart file is gone instead of retrying it forever", async () => {
    const store = await startStore();

    server.state.goneFileIds.add("file-gone");
    store.apply([put(createStroke("orphan", { songFileId: "file-gone" })), put(createStroke("a"))]);
    await settle();

    expect(store.getSnapshot().status).toBe("saved");
    expect(device.outbox.size).toBe(0);
    expect(store.readPage({ songFileId: "file-gone", page: 1 }, undefined)).toEqual([]);
    expect(idsOn(store)).toEqual(["a"]);
  });

  it("should drop only the stroke the server refuses and save the rest of the batch", async () => {
    const store = await startStore();

    server.state.refusedIds.add("bad");
    store.apply([put(createStroke("a")), put(createStroke("bad")), put(createStroke("b"))]);
    await settle();

    expect([...server.rows.keys()].sort()).toEqual(["a", "b"]);
    expect(store.getSnapshot().status).toBe("saved");
    expect(idsOn(store)).toEqual(["a", "b"]);
    expect(device.outbox.size).toBe(0);
  });

  it("should split a large outbox across calls and save all of it", async () => {
    const store = await startStore();
    const longPoints = Array.from({ length: 5000 }, (): [number, number, number] => [1, 2, 0.5]);

    store.apply(
      Array.from({ length: 12 }, (_unused, index) =>
        put(createStroke(`long-${index}`, { points: longPoints })),
      ),
    );
    await settle();

    expect(server.rows.size).toBe(12);
    expect(vi.mocked(server.transport.sync).mock.calls.length).toBeGreaterThan(1);
    vi.mocked(server.transport.sync).mock.calls.forEach(([{ puts }]) => {
      expect(puts.reduce((total, stroke) => total + stroke.points.length, 0)).toBeLessThanOrEqual(
        20_000,
      );
    });
  });

  it("should tell subscribers about every change and stop after they unsubscribe", async () => {
    const store = await startStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);

    store.apply([put(createStroke("a"))]);

    expect(listener).toHaveBeenCalledTimes(1);

    await settle();

    expect(listener).toHaveBeenCalledTimes(2);

    unsubscribe();
    store.apply([put(createStroke("b"))]);

    expect(listener).toHaveBeenCalledTimes(2);
  });
});
