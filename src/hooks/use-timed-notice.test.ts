import { onlineManager, QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, renderHook } from "@testing-library/react";
import { createElement } from "react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ChartNotice } from "@/lib/chords/chart-notice";
import { readChartMutationKey } from "@/api/chart-readings/read";
import { useTimedNotice } from "./use-timed-notice";

const waiting: ChartNotice = {
  text: "Changing to E.",
  actions: [],
  wait: { key: "E", text: "Changing to E", slowText: "Still changing.", offlineText: "No connection." },
};

const client = new QueryClient();
const wrapper = ({ children }: { children: ReactNode }) =>
  createElement(QueryClientProvider, { client }, children);

describe("useTimedNotice", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    onlineManager.setOnline(true);
    vi.useRealTimers();
  });

  it("should count down, say more once that runs longer than promised, and start over for another key or chart", () => {
    const { result, rerender } = renderHook(
      ({ notice, chartId }: { notice: ChartNotice; chartId: string }) =>
        useTimedNotice(notice, chartId),
      { wrapper, initialProps: { notice: waiting, chartId: "first" } },
    );

    expect(result.current?.text).toBe("Changing to E, about 25 seconds.");
    act(() => void vi.advanceTimersByTime(7000));
    expect(result.current?.text).toBe("Changing to E, about 19 seconds.");
    act(() => void vi.advanceTimersByTime(21_000));
    expect(result.current?.text).toBe("Changing to E, almost there.");
    act(() => void vi.advanceTimersByTime(9000));
    expect(result.current?.text).toBe("Still changing.");

    const other = { ...waiting, wait: { ...waiting.wait!, key: "F" } };

    rerender({ notice: other, chartId: "first" });
    expect(result.current?.text).toBe("Changing to E, about 25 seconds.");
    act(() => void vi.advanceTimersByTime(37_000));
    expect(result.current?.text).toBe("Still changing.");
    rerender({ notice: other, chartId: "second" });
    expect(result.current?.text).toBe("Changing to E, about 25 seconds.");
  });

  it("should not start over when the reading ends a moment before its chords arrive", async () => {
    const { result } = renderHook(() => useTimedNotice(waiting, "third"), { wrapper });
    const mutation = client.getMutationCache().build(client, {
      mutationKey: readChartMutationKey,
      mutationFn: () => new Promise((resolve) => window.setTimeout(resolve, 28_000)),
    });

    act(() => void mutation.execute({ id: "third" }));
    await act(() => vi.advanceTimersByTimeAsync(27_500));
    expect(result.current?.text).toBe("Changing to E, almost there.");
    await act(() => vi.advanceTimersByTimeAsync(1500));
    expect(result.current?.text).toBe("Changing to E, almost there.");
  });

  it("should say when the connection is what it waits for", () => {
    const { result } = renderHook(() => useTimedNotice(waiting, "first"), { wrapper });

    act(() => onlineManager.setOnline(false));
    expect(result.current?.text).toBe("No connection.");
  });

  it("should leave a notice that waits for nothing alone", () => {
    const { result } = renderHook(() => useTimedNotice({ text: "Pick a key.", actions: [] }, "first"), {
      wrapper,
    });

    act(() => void vi.advanceTimersByTime(20_000));
    expect(result.current?.text).toBe("Pick a key.");
  });
});
