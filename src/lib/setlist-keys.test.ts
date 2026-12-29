import { describe, expect, it } from "vitest";
import {
  describeChange,
  getDroppedKey,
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
      "Team's key changed from D to E",
    );
    expect(describeChange(noteFirstKeys(opened, { unkeyed: "G" }), "unkeyed", "G")).toBeUndefined();
  });

  it("should keep an own key for a song the team has no key for", () => {
    const own = setOwnKey(NOTHING, "song", { key: "G", teamKey: "" });

    expect(getOwnKey(own, "song", "")).toBe("G");
    expect(hasChosenKey(own, "song", undefined)).toBe(true);
    expect(getOwnKey(own, "song", "E")).toBeUndefined();
  });

  it("should drop the notice once the chart was opened", () => {
    const opened = noteFirstKeys(NOTHING, { song: "D" });

    expect(describeChange(markSeen(opened, "song", "E"), "song", "E")).toBeUndefined();
  });

  it("should keep a person's own key until the team's key changes, then offer it back", () => {
    const own = setOwnKey(noteFirstKeys(NOTHING, { song: "E" }), "song", { key: "D", teamKey: "E" });

    expect(getOwnKey(own, "song", "E")).toBe("D");
    expect(getOwnKey(own, "song", "F")).toBeUndefined();
    expect(describeChange(own, "song", "F")).toBe("Team's key changed from E to F");
    expect(getDroppedKey(own, "song", "F")).toBe("D");
    expect(getDroppedKey(own, "song", "D")).toBeUndefined();

    const seen = markSeen(own, "song", "F");

    expect(describeChange(seen, "song", "F")).toBeUndefined();
    expect(getOwnKey(seen, "song", "E")).toBeUndefined();
    expect(getDroppedKey(seen, "song", "F")).toBeUndefined();
  });

  it("should keep a person's own key when the leader only writes the same key another way", () => {
    const own = setOwnKey(noteFirstKeys(NOTHING, { song: "F#" }), "song", { key: "D", teamKey: "F#" });

    expect(getOwnKey(own, "song", "Gb")).toBe("D");
    expect(getDroppedKey(own, "song", "Gb")).toBeUndefined();
    expect(getOwnKey(markSeen(own, "song", "Gb"), "song", "Gb")).toBe("D");
  });

  it("should let a person write the team's key another way without losing or gaining a key", () => {
    const own = setOwnKey(NOTHING, "song", { key: "Gb", teamKey: "F#" });

    expect(getOwnKey(own, "song", "F#")).toBe("Gb");
    expect(getOwnKey(own, "song", "Gb")).toBeUndefined();
    expect(getDroppedKey(own, "song", "A")).toBeUndefined();
    expect(getOwnKey(setOwnKey(NOTHING, "song", { teamKey: "F#" }), "song", "Gb")).toBeUndefined();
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
    expect(getDroppedKey(stayed, "song", "F")).toBeUndefined();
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
