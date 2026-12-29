import { describe, expect, it } from "vitest";
import type { Setlist } from "@/types";
import { findSectionOrder, getSongNotes, listLastNotes, signNotes } from "./song-notes";

/** Writes an order the way people do, to compare it in one glance. */
function writeOrder(notes: string): string | undefined {
  return findSectionOrder(notes)
    ?.sectionOrder.map(({ label, repeat }) => (repeat === 1 ? label : `${label} x${repeat}`))
    .join(", ");
}

describe("findSectionOrder", () => {
  it.each([
    ["v1 -> c -> v2 -> v3 -> c -> bx3 -> c", "Verse 1, Chorus, Verse 2, Verse 3, Chorus, Bridge x3, Chorus"],
    ["V1 C V2 C B x3 C", "Verse 1, Chorus, Verse 2, Chorus, Bridge x3, Chorus"],
    ["Intro, Verse 1, Pre-chorus, Chorus (x2), Outro", "Intro, Verse 1, Pre-chorus, Chorus x2, Outro"],
    ["order: v pre c 2x b", "Verse, Pre-chorus, Chorus x2, Bridge"],
    ["verse 1 | chorus | b 3x | tag", "Verse 1, Chorus, Bridge x3, Tag"],
    ["v1-c-v2-c-b-c2", "Verse 1, Chorus, Verse 2, Chorus, Bridge, Chorus 2"],
    ["intro – v1 – c – instr – end", "Intro, Verse 1, Chorus, Instrumental, Outro"],
  ])("should read %s", (typed, order) => {
    expect(writeOrder(typed)).toBe(order);
  });

  it.each([
    "Start with just keys and vocals",
    "Repeat the bridge twice",
    "Skip verse 2",
    "verse 2 chorus",
    "C B C B",
    "C G Am F",
    "v1 c v2 softly",
    "",
  ])("should leave %j alone", (typed) => {
    expect(findSectionOrder(typed)).toBeUndefined();
  });

  it("should keep the other lines as notes, and give every part its own id", () => {
    const found = findSectionOrder("Start quietly\nv1 c v2 c\nDrums drop out");

    expect(found?.notes).toBe("Start quietly\nDrums drop out");
    expect(new Set(found?.sectionOrder.map(({ id }) => id)).size).toBe(4);
  });
});

describe("getSongNotes", () => {
  const order = [{ id: "one", type: "verse" as const, label: "Verse 1" }];

  it("should have nothing for blank notes", () => {
    expect(getSongNotes({ notes: " \n", sectionOrder: [], song: {} })).toBeUndefined();
  });

  it("should use the song's own order until the setlist has one, even an empty one", () => {
    const song = { defaultSectionOrder: order };

    expect(getSongNotes({ song })?.sectionOrder).toBe(order);
    expect(getSongNotes({ sectionOrder: [], song })).toBeUndefined();
  });

  it("should tell a change of the order or the words apart, but not a new id", () => {
    const sign = (id: string, repeat: number, notes = "") =>
      signNotes({ notes, sectionOrder: [{ id, type: "bridge", label: "Bridge", repeat }] });

    expect(sign("one", 1)).toBe(sign("two", 1));
    expect(sign("one", 1)).not.toBe(sign("one", 2));
    expect(sign("one", 1)).not.toBe(sign("one", 1, "Quietly"));
  });
});

describe("listLastNotes", () => {
  it("should find the latest notes from another setlist, and skip blank ones", () => {
    const setlists = [
      { id: "now", date: "2026-12-27", songs: [{ songId: "song", notes: "This one" }] },
      { id: "old", date: "2026-11-01", songs: [{ songId: "song", notes: "Older" }] },
      { id: "last", date: "2026-11-21", songs: [{ songId: "song", notes: "Start quietly " }] },
      { id: "blank", date: "2026-12-01", songs: [{ songId: "song", notes: "\n" }] },
    ] as unknown as Setlist[];

    expect(listLastNotes(setlists, "now").get("song")).toEqual({
      notes: "Start quietly",
      sectionOrder: [],
      date: "2026-11-21",
    });
  });
});
