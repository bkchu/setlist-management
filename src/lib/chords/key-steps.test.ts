import { describe, expect, it } from "vitest";
import { getOtherSpelling, listPitches } from "./key-steps";

describe("listPitches", () => {
  it("should give 12 keys going up from C, spelled like the first key given for a pitch", () => {
    const keys = listPitches(["Gb", "F#", undefined, "Bb"]);

    expect(keys).toHaveLength(12);
    expect(keys[0]).toBe("C");
    expect(keys[6]).toBe("Gb");
  });
});

describe("getOtherSpelling", () => {
  it("should only name a second spelling where charts use one", () => {
    expect(getOtherSpelling("F#")).toBe("Gb");
    expect(getOtherSpelling("G")).toBeUndefined();
  });
});
