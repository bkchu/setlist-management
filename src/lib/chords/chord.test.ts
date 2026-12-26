import { describe, expect, it } from "vitest";
import { getCapoFret, isChord, isLabelForKey, isSameKey, transposeChord } from "./chord";

const FROM_C = ["C", "Dm", "Em", "F", "G", "Am", "Bdim"];

describe("transposeChord", () => {
  it.each([
    ["D", ["D", "Em", "F#m", "G", "A", "Bm", "C#dim"]],
    ["Eb", ["Eb", "Fm", "Gm", "Ab", "Bb", "Cm", "Ddim"]],
    ["B", ["B", "C#m", "D#m", "E", "F#", "G#m", "A#dim"]],
    ["Db", ["Db", "Ebm", "Fm", "Gb", "Ab", "Bbm", "Cdim"]],
    ["F#", ["F#", "G#m", "A#m", "B", "C#", "D#m", "Fdim"]],
    ["Gb", ["Gb", "Abm", "Bbm", "B", "Db", "Ebm", "Fdim"]],
  ])("should spell the chords of C the way %s is written", (to, expected) => {
    expect(FROM_C.map((chord) => transposeChord(chord, { from: "C", to }))).toEqual(expected);
  });

  it.each([
    ["E/G#", "E", "D", "D/F#"],
    ["Asus2/C#", "A", "C", "Csus2/E"],
    ["C#m11", "E", "G", "Em11"],
    ["Gmaj9/B", "G", "Bb", "Bbmaj9/D"],
    ["D(add9)", "D", "E", "E(add9)"],
    ["Bm7(b5)", "A", "G", "Am7(b5)"],
    ["/F#", "D", "E", "/G#"],
    ["B♭", "F", "G", "C"],
    ["A#", "E", "Eb", "A"],
  ])("should move %s from %s to %s as %s", (chord, from, to, expected) => {
    expect(transposeChord(chord, { from, to })).toBe(expected);
  });

  it("should come back to the same chord when moved to any key and back", () => {
    const keys = ["G", "F", "E", "Eb", "D", "C", "B", "Bb", "A", "Ab"];

    keys.forEach((to) => {
      FROM_C.forEach((chord) => {
        const moved = transposeChord(chord, { from: "C", to });

        expect(transposeChord(moved, { from: to, to: "C" })).toBe(chord);
      });
    });
  });

  it("should leave text that is not a chord alone", () => {
    expect(transposeChord("N.C.", { from: "C", to: "D" })).toBe("N.C.");
  });
});

describe("isChord", () => {
  it.each(["G", "Bbmaj7", "F#m7b5", "Csus4", "C2", "A4", "G/B", "/E", "D(add9)", "E+", "Ab"])(
    "should accept %s",
    (chord) => {
      expect(isChord(chord)).toBe(true);
    },
  );

  it.each(["", "H", "F#mC#m7", "Verse", "x2", "N.C.", "EB/D#", "G/"])(
    "should reject %j",
    (text) => {
      expect(isChord(text)).toBe(false);
    },
  );
});

describe("isSameKey and isLabelForKey", () => {
  it("should treat the two names of one pitch as the same key", () => {
    expect(isSameKey("F#", "Gb")).toBe(true);
    expect(isSameKey("C#", "Db")).toBe(true);
    expect(isSameKey("G", "D")).toBe(false);
  });

  it("should accept a minor song filed under its own letter or its relative major", () => {
    expect(isLabelForKey("E", "Em")).toBe(true);
    expect(isLabelForKey("G", "Em")).toBe(true);
    expect(isLabelForKey("D", "Em")).toBe(false);
    expect(isLabelForKey("G", "D")).toBe(false);
  });
});

describe("getCapoFret", () => {
  it.each([
    ["E", "D", 2],
    ["B", "G", 4],
    ["C", "A", 3],
    ["D", "D", undefined],
    ["D", "E", undefined],
  ])("should place a capo for team key %s and shapes in %s at %s", (team, shape, fret) => {
    expect(getCapoFret(team, shape)).toBe(fret);
  });
});
