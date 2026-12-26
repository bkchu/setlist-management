import { describe, expect, it } from "vitest";
import {
  describeChange,
  getOwnKey,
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
      "Key changed, D to E",
    );
    expect(describeChange(noteFirstKeys(opened, { unkeyed: "G" }), "unkeyed", "G")).toBeUndefined();
  });

  it("should drop the notice once the chart was opened", () => {
    const opened = noteFirstKeys(NOTHING, { song: "D" });

    expect(describeChange(markSeen(opened, "song", "E"), "song", "E")).toBeUndefined();
  });

  it("should keep a person's own key until the team's key changes, then say it was cleared", () => {
    const own = setOwnKey(noteFirstKeys(NOTHING, { song: "E" }), "song", { key: "D", teamKey: "E" });

    expect(getOwnKey(own, "song", "E")).toBe("D");
    expect(getOwnKey(own, "song", "F")).toBeUndefined();
    expect(describeChange(own, "song", "F")).toBe(
      "Key changed, E to F. Your own key was cleared",
    );

    const seen = markSeen(own, "song", "F");

    expect(describeChange(seen, "song", "F")).toBeUndefined();
    expect(getOwnKey(seen, "song", "E")).toBeUndefined();
  });

  it("should go back to the team's key when it is picked or the own key is cleared", () => {
    const own = setOwnKey(NOTHING, "song", { key: "D", teamKey: "E" });

    expect(getOwnKey(setOwnKey(own, "song", { teamKey: "E" }), "song", "E")).toBeUndefined();
    expect(
      getOwnKey(setOwnKey(own, "song", { key: "E", teamKey: "E" }), "song", "E"),
    ).toBeUndefined();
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
