import { describe, expect, it } from "vitest";
import {
  describeChange,
  getDroppedCapo,
  getOwnKey,
  hasChosenKey,
  markSeen,
  noteFirstKeys,
  readSetlistKeys,
  saveSetlistKeys,
  setOwnKey,
} from "./setlist-keys";

const NOTHING = { seen: {}, own: {} };

describe("setlist keys on this device", () => {
  it("should not call the first key a change, and should call the next one", () => {
    const opened = noteFirstKeys(NOTHING, { song: "D", unkeyed: "" });

    expect(describeChange(opened, "song", "D")).toBeUndefined();
    expect(describeChange(noteFirstKeys(opened, { song: "E" }), "song", "E")).toBe(
      "The team's key changed from D to E.",
    );
    expect(describeChange(noteFirstKeys(opened, { unkeyed: "G" }), "unkeyed", "G")).toBeUndefined();
  });

  it("should drop the notice once the chart was opened", () => {
    const opened = noteFirstKeys(NOTHING, { song: "D" });

    expect(describeChange(markSeen(opened, "song", "E"), "song", "E")).toBeUndefined();
  });

  it("should keep a person's capo until the team's key changes, and bring it back when that key is back", () => {
    const own = setOwnKey(noteFirstKeys(NOTHING, { song: "E" }), "song", { key: "D", teamKey: "E" });

    expect(getOwnKey(own, "song", "E")).toBe("D");
    expect(getOwnKey(own, "song", "F")).toBeUndefined();
    expect(getOwnKey(own, "song", undefined)).toBeUndefined();
    expect(describeChange(own, "song", "F")).toBe("The team's key changed from E to F.");

    const seen = markSeen(own, "song", "F");

    expect(describeChange(seen, "song", "F")).toBeUndefined();
    expect(getDroppedCapo(seen, "song", "F")).toBeUndefined();
    expect(getOwnKey(markSeen(seen, "song", "E"), "song", "E")).toBe("D");
  });

  it("should keep a person's capo when the leader only writes the same key another way", () => {
    const own = setOwnKey(noteFirstKeys(NOTHING, { song: "F#" }), "song", { key: "D", teamKey: "F#" });

    expect(getOwnKey(own, "song", "Gb")).toBe("D");
    expect(getDroppedCapo(own, "song", "Gb")).toBeUndefined();
    expect(getOwnKey(markSeen(own, "song", "Gb"), "song", "Gb")).toBe("D");
  });

  it("should not take a key no capo reaches for someone's own", () => {
    expect(getOwnKey(setOwnKey(NOTHING, "song", { key: "Gb", teamKey: "F#" }), "song", "F#")).toBeUndefined();
    // From F down to E is 11 frets up.
    expect(getOwnKey(setOwnKey(NOTHING, "song", { key: "F", teamKey: "E" }), "song", "E")).toBeUndefined();
  });

  it("should go back to the team's key when it is picked or the own key is cleared", () => {
    const own = setOwnKey(NOTHING, "song", { key: "D", teamKey: "E" });

    expect(getOwnKey(setOwnKey(own, "song", { teamKey: "E" }), "song", "E")).toBeUndefined();
    expect(
      getOwnKey(setOwnKey(own, "song", { key: "E", teamKey: "E" }), "song", "E"),
    ).toBeUndefined();
  });

  it("should tell that someone chose to stay in the team's key, until that key changes", () => {
    const stayed = setOwnKey(NOTHING, "song", { teamKey: "E" });

    expect(hasChosenKey(NOTHING, "song", "E")).toBe(false);
    expect(hasChosenKey(stayed, "song", "E")).toBe(true);
    expect(hasChosenKey(stayed, "song", "F")).toBe(false);
    // Whoever picks has seen the team's key.
    expect(
      describeChange(
        setOwnKey(noteFirstKeys(NOTHING, { song: "D" }), "song", { teamKey: "E" }),
        "song",
        "E",
      ),
    ).toBeUndefined();
    // They had no key of their own to lose.
    expect(getDroppedCapo(stayed, "song", "F")).toBeUndefined();
  });

  it("should remember each setlist on its own and survive broken storage", () => {
    const own = setOwnKey(NOTHING, "song", { key: "D", teamKey: "E" });

    saveSetlistKeys("first", own);
    window.localStorage.setItem("setlist-keys:broken", "{oops");

    expect(readSetlistKeys("first")).toEqual(own);
    expect(readSetlistKeys("second")).toEqual(NOTHING);
    expect(readSetlistKeys("broken")).toEqual(NOTHING);
  });
});

describe("getDroppedCapo", () => {
  it.each([
    ["the same shapes where they still sit low on the neck", "E", "C", "F", { oldFret: 4, fret: 5, shapeKey: "C" }],
    ["no capo where the new key is easy without one", "E", "D", "C", { oldFret: 2, shapeKey: "D" }],
    ["no capo rather than one high on the neck", "E", "C", "G", { oldFret: 4, shapeKey: "C" }],
    ["the lowest open shapes where the new key is hard without a capo", "C", "A", "Ab", { oldFret: 3, fret: 1, shapeKey: "G" }],
  ])("should suggest %s", (_name, teamKey, key, newKey, dropped) => {
    const own = setOwnKey(NOTHING, "song", { key, teamKey });

    expect(getDroppedCapo(own, "song", newKey)).toEqual(dropped);
  });

  it("should have nothing to say to someone who had no capo", () => {
    const seen = noteFirstKeys(NOTHING, { song: "E" });

    expect(getDroppedCapo(seen, "song", "F")).toBeUndefined();
  });
});
