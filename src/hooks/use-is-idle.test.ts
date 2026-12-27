import { act, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useIsIdle } from "./use-is-idle";

/** Touches a place on the page; jsdom's own pointer events leave out where that is. */
const touch = (type: string, left = 100) =>
  act(() => void document.body.dispatchEvent(
    new MouseEvent(type, { bubbles: true, clientX: left, clientY: 200 }),
  ));

describe("useIsIdle", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("should turn idle after a few quiet seconds and wake on a touch", () => {
    const { result } = renderHook(() => useIsIdle(true, 4000));

    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current).toBe(true);

    touch("pointerdown");
    touch("pointerup");
    // The click of this tap is still to come, and must not land on what comes back.
    expect(result.current).toBe(true);
    act(() => void vi.advanceTimersByTime(400));
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(3000));
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(2000));
    expect(result.current).toBe(true);
  });

  it("should stay awake under a finger that rests on the screen, and wake at once for a key", () => {
    const { result } = renderHook(() => useIsIdle(true, 4000));

    fireEvent.pointerDown(document.body);
    act(() => void vi.advanceTimersByTime(9000));
    expect(result.current).toBe(false);
    fireEvent.pointerCancel(document.body);
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current).toBe(true);
    fireEvent.keyDown(document.body);
    expect(result.current).toBe(false);
  });

  it("should start over when there is something new to read", () => {
    const { result, rerender } = renderHook(
      ({ resetKey }: { resetKey: string }) => useIsIdle(true, 4000, { resetKey }),
      { initialProps: { resetKey: "first" } },
    );

    act(() => void vi.advanceTimersByTime(5000));
    rerender({ resetKey: "second" });
    expect(result.current).toBe(false);
    act(() => void vi.advanceTimersByTime(5000));
    expect(result.current).toBe(true);
  });

  it.each([
    ["a swipe", () => {
      touch("pointerdown", 300);
      touch("pointerup", 80);
    }],
    ["a scroll", () => {
      touch("pointerdown");
      touch("pointercancel");
    }],
    ["a pinch whose fingers lift one after the other", () => {
      const pinch = (type: string, pointerId: number, left: number) =>
        act(() => {
          const pinched = new MouseEvent(type, { bubbles: true, clientX: left, clientY: 200 });

          Object.defineProperties(pinched, {
            pointerId: { value: pointerId },
            isPrimary: { value: pointerId === 1 },
          });
          document.body.dispatchEvent(pinched);
        });

      pinch("pointerdown", 1, 100);
      pinch("pointerdown", 2, 200);
      pinch("pointerup", 1, 100);
      pinch("pointermove", 2, 201);
      pinch("pointerup", 2, 201);
    }],
    ["a page turner's pedal", () => {
      fireEvent.keyDown(document.body, { key: "ArrowRight" });
    }],
  ])("should stay idle through %s", (_name, turnPage) => {
    const { result } = renderHook(() => useIsIdle(true, 4000));

    act(() => void vi.advanceTimersByTime(5000));
    turnPage();
    act(() => void vi.advanceTimersByTime(1000));
    expect(result.current).toBe(true);
  });
});
