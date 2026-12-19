import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartInkStroke, InkStroke } from "@/components/charts/ink/ink-types";

const server = vi.hoisted(() => ({ rows: new Map<string, ChartInkStroke>() }));

vi.mock("@/server/functions/chart-ink", () => ({
  listChartInkFn: async ({ data }: { data: { songFileIds: string[]; setlistId?: string } }) =>
    [...server.rows.values()].filter(
      (stroke) =>
        data.songFileIds.includes(stroke.songFileId) &&
        (stroke.setlistId === undefined || stroke.setlistId === data.setlistId),
    ),
  syncChartInkFn: async ({ data }: { data: { puts: ChartInkStroke[]; removes: string[] } }) => {
    data.puts.forEach((stroke) => server.rows.set(stroke.id, stroke));
    data.removes.forEach((strokeId) => server.rows.delete(strokeId));

    return { skippedStrokeIds: [] };
  },
}));

import { useChartInk } from "@/components/charts/ink/use-chart-ink";

const SUNDAY = "setlist-sunday";
let fileCount = 0;

function createDrawn(strokeId: string): InkStroke {
  return {
    id: strokeId,
    tool: "pen",
    color: "#d92d20",
    size: 4.5,
    opacity: 1,
    hasPressure: false,
    points: [[1.004, 2, 0.5]],
  };
}

describe("useChartInk", () => {
  let page: { songFileId: string; page: number };

  async function openViewer(setlistId?: string) {
    const rendered = renderHook(() =>
      useChartInk({ setlistId, songFileIds: [page.songFileId], isOpen: true }),
    );

    await act(() => vi.advanceTimersByTimeAsync(0));

    return rendered;
  }

  async function waitForSync() {
    await act(() => vi.advanceTimersByTimeAsync(1000));
  }

  function idsOf(strokes: ChartInkStroke[]): string[] {
    return strokes.map((stroke) => stroke.id);
  }

  beforeEach(() => {
    vi.useFakeTimers();
    server.rows.clear();
    fileCount += 1;
    page = { songFileId: `file-${fileCount}`, page: 1 };
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should save a drawn stroke on the active layer of its page", async () => {
    const { result } = await openViewer(SUNDAY);

    act(() => result.current.addStroke(page, createDrawn("a"), SUNDAY));
    act(() => result.current.addStroke(page, createDrawn("b"), undefined));
    await waitForSync();

    expect(result.current.status).toBe("saved");
    expect(server.rows.get("a")).toEqual({
      ...createDrawn("a"),
      ...page,
      points: [[1, 2, 0.5]],
      setlistId: SUNDAY,
      drawnAt: expect.any(Number),
    });
    expect(server.rows.get("b")?.setlistId).toBeUndefined();
    expect(result.current.hasSetInk(page)).toBe(true);
  });

  it("should undo and redo a stroke, and save each step", async () => {
    const { result } = await openViewer();

    act(() => result.current.addStroke(page, createDrawn("a"), undefined));
    await waitForSync();

    expect(result.current.canUndo(page)).toBe(true);
    expect(result.current.canRedo(page)).toBe(false);

    act(() => result.current.undo(page));

    expect(result.current.visibleStrokes(page)).toEqual([]);
    expect(result.current.canRedo(page)).toBe(true);

    await waitForSync();

    expect(server.rows.size).toBe(0);

    act(() => result.current.redo(page));
    await waitForSync();

    expect(idsOf(result.current.visibleStrokes(page))).toEqual(["a"]);
    expect([...server.rows.keys()]).toEqual(["a"]);
  });

  it("should undo two strokes when undo is tapped twice before the screen updates", async () => {
    const { result } = await openViewer();

    act(() => result.current.addStroke(page, createDrawn("a"), undefined));
    act(() => result.current.addStroke(page, createDrawn("b"), undefined));
    act(() => {
      result.current.undo(page);
      result.current.undo(page);
    });

    expect(result.current.visibleStrokes(page)).toEqual([]);

    await waitForSync();

    expect(server.rows.size).toBe(0);
  });

  it("should bring an erased stroke back on undo, even one that someone else drew", async () => {
    server.rows.set("theirs", { ...createDrawn("theirs"), ...page });

    const { result } = await openViewer();

    act(() => {
      result.current.removeStroke(page, "theirs");
      result.current.removeStroke(page, "theirs");
    });
    await waitForSync();

    expect(server.rows.size).toBe(0);

    act(() => result.current.undo(page));

    expect(result.current.canUndo(page)).toBe(false);

    await waitForSync();

    expect([...server.rows.keys()]).toEqual(["theirs"]);
  });

  it("should clear only the active layer of the page and undo it in one step", async () => {
    const { result } = await openViewer(SUNDAY);

    act(() => {
      result.current.addStroke(page, createDrawn("set-1"), SUNDAY);
      result.current.addStroke(page, createDrawn("set-2"), SUNDAY);
      result.current.addStroke(page, createDrawn("lasting"), undefined);
      result.current.addStroke({ ...page, page: 2 }, createDrawn("page-two"), SUNDAY);
    });
    act(() => result.current.clearPage(page, SUNDAY));
    await waitForSync();

    expect([...server.rows.keys()].sort()).toEqual(["lasting", "page-two"]);

    act(() => result.current.undo(page));
    await waitForSync();

    expect([...server.rows.keys()].sort()).toEqual(["lasting", "page-two", "set-1", "set-2"]);
  });

  it("should move the page's notes for this set to every time and undo the move", async () => {
    const { result } = await openViewer(SUNDAY);

    act(() => result.current.addStroke(page, createDrawn("a"), SUNDAY));
    act(() => result.current.keepOnChart(page));
    await waitForSync();

    expect(server.rows.get("a")?.setlistId).toBeUndefined();
    expect(result.current.hasSetInk(page)).toBe(false);

    act(() => result.current.undo(page));
    await waitForSync();

    expect(server.rows.get("a")?.setlistId).toBe(SUNDAY);
  });

  it("should forget undo steps once the viewer closes but keep the ink", async () => {
    const first = await openViewer();

    act(() => first.result.current.addStroke(page, createDrawn("a"), undefined));
    await waitForSync();
    first.unmount();

    const second = await openViewer();

    expect(idsOf(second.result.current.visibleStrokes(page))).toEqual(["a"]);
    expect(second.result.current.canUndo(page)).toBe(false);
  });

  it("should ignore a stroke whose points are not finite numbers", async () => {
    const { result } = await openViewer();

    act(() =>
      result.current.addStroke(
        page,
        { ...createDrawn("a"), points: [[Number.NaN, 2, 0.5]] },
        undefined,
      ),
    );

    expect(result.current.visibleStrokes(page)).toEqual([]);
    expect(result.current.canUndo(page)).toBe(false);
  });
});
