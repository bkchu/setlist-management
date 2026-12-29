import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import type { Setlist } from "@/types";
import { useNewNotes } from "./use-new-notes";

/** Builds a setlist with one song and the notes given. */
function makeSetlist(notes: string, setlistId = "setlist") {
  return {
    id: setlistId,
    songs: [{ id: "entry", songId: "song", notes, sectionOrder: [], song: { id: "song" } }],
  } as unknown as Setlist;
}

/** Opens the setlist again and again on the same device. */
function openSetlist(notes: string) {
  return renderHook(({ setlist }) => useNewNotes(setlist), {
    initialProps: { setlist: makeSetlist(notes) },
  });
}

describe("useNewNotes", () => {
  beforeEach(() => window.localStorage.clear());

  it("should not call the first notes someone sees new", () => {
    expect([...openSetlist("Skip verse 2").result.current.newNotesIds]).toEqual([]);
  });

  it("should call notes new when they changed since the last visit, until they are read", () => {
    openSetlist("Skip verse 2").unmount();

    const { result } = openSetlist("Skip verse 3");

    expect([...result.current.newNotesIds]).toEqual(["entry"]);
    act(() => result.current.markNotesSeen("entry"));
    expect([...result.current.newNotesIds]).toEqual([]);
  });

  it("should call notes new that were added to a song without any", () => {
    openSetlist("").unmount();

    expect([...openSetlist("Skip verse 2").result.current.newNotesIds]).toEqual(["entry"]);
  });

  it("must not call removed notes new", () => {
    openSetlist("Skip verse 2").unmount();

    expect([...openSetlist("").result.current.newNotesIds]).toEqual([]);
  });

  it("should notice a change while the setlist is open", () => {
    const { result, rerender } = openSetlist("Skip verse 2");

    rerender({ setlist: makeSetlist("Skip verse 3") });

    expect([...result.current.newNotesIds]).toEqual(["entry"]);
  });

  it("must settle when every render brings a new copy of the same setlist", () => {
    const { result } = renderHook(() => useNewNotes(makeSetlist("Skip verse 2")));

    expect([...result.current.newNotesIds]).toEqual([]);
  });

  it("must not carry one setlist's notes over to another", () => {
    const { result, rerender } = openSetlist("Skip verse 2");

    rerender({ setlist: makeSetlist("Skip verse 3", "other") });

    expect([...result.current.newNotesIds]).toEqual([]);
  });
});
