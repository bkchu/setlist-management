import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Setlist } from "@/types";
import { useSetlistKeys } from "./use-setlist-keys";

/** Makes a setlist with one song in a key. */
function makeSetlist(key: string): Setlist {
  return {
    id: "sunday",
    songs: [{ id: "entry", songId: "song", key }],
  } as unknown as Setlist;
}

function renderKeys(key: string) {
  return renderHook(({ setlist }) => useSetlistKeys(setlist), {
    initialProps: { setlist: makeSetlist(key) },
  });
}

describe("useSetlistKeys", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("should tell of a changed key until its chart was seen", () => {
    const { result, rerender } = renderKeys("D");

    expect(result.current.changeNotices.size).toBe(0);
    rerender({ setlist: makeSetlist("E") });
    expect(result.current.changeNotices.get("song")).toBe("The team's key changed from D to E.");

    act(() => result.current.markKeySeen("song"));
    expect(result.current.changeNotices.size).toBe(0);
  });

  it("should keep a picked capo on this device, with when it was picked", () => {
    const { result } = renderKeys("E");

    act(() => result.current.pickOwnKey("song", "C"));

    const { result: reopened } = renderKeys("E");

    expect(reopened.current.getViewedKey("song")).toBe("C");
    expect(reopened.current.getPickedAt("song")).toMatch(/^\d{4}-/);
  });

  it("should offer last time's capo in another setlist, but not where someone already answered", () => {
    const { result } = renderKeys("E");

    act(() => result.current.pickOwnKey("song", "C"));
    expect(result.current.lastOwnKeys).toEqual({});

    const { result: next } = renderHook(() =>
      useSetlistKeys({ ...makeSetlist("E"), id: "next-sunday" }),
    );

    expect(next.current.lastOwnKeys).toEqual({ song: "C" });
    act(() => next.current.pickOwnKey("song", undefined));
    expect(next.current.lastOwnKeys).toEqual({});
  });

  it("should spare whoever changed the key the news of it", () => {
    const { result, rerender } = renderKeys("D");

    act(() => result.current.markKeyChanged("song", "E"));
    rerender({ setlist: makeSetlist("E") });

    expect(result.current.changeNotices.size).toBe(0);
  });

  it("should still tell whoever changed the key when it costs them their capo", () => {
    const { result, rerender } = renderKeys("E");

    act(() => result.current.pickOwnKey("song", "D"));
    act(() => result.current.markKeyChanged("song", "C"));
    rerender({ setlist: makeSetlist("C") });

    expect(result.current.changeNotices.get("song")).toBe("The team's key changed from E to C.");
    expect(result.current.droppedCapos.get("song")).toEqual({ oldFret: 2, shapeKey: "D" });
  });

  it("should not call it news when someone takes their own change back", () => {
    const { result, rerender } = renderKeys("D");

    act(() => result.current.markKeyChanged("song", "E"));
    rerender({ setlist: makeSetlist("E") });
    act(() => result.current.markKeyUndone("song", "D"));
    rerender({ setlist: makeSetlist("D") });

    expect(result.current.changeNotices.size).toBe(0);
  });
});
