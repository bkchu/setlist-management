import { describe, expect, it } from "vitest";
import { countHalfSteps, describeDistance, describePreview, getOtherSpelling, listPitches, stepKey } from "./key-steps";

describe("listPitches", () => {
  it("should give 12 keys going up from C, spelled like the first key given for a pitch", () => {
    const keys = listPitches(["Gb", "F#", undefined, "Bb"]);

    expect(keys).toHaveLength(12);
    expect(keys[0]).toBe("C");
    expect(keys[6]).toBe("Gb");
  });
});

describe("stepKey", () => {
  it.each([
    ["E", 1, "F"],
    ["C", -1, "B"],
    ["B", 1, "C"],
    ["Gb", 1, "G"],
  ])("should go from %s by %i to %s", (key, halfSteps, next) => {
    expect(stepKey(key, halfSteps)).toBe(next);
  });
});

describe("countHalfSteps", () => {
  it.each([
    ["D", "E", 2],
    ["D", "C", -2],
    ["C", "F#", 6],
    ["A", "C", 3],
  ])("should count from %s to %s as %i", (from, to, steps) => {
    expect(countHalfSteps(from, to)).toBe(steps);
  });
});

describe("describeDistance", () => {
  it.each([
    ["D", "E", "2 half steps up from D."],
    ["D", "Db", "1 half step down from D."],
    ["F#", "Gb", "The key the chart is written in."],
    [undefined, "D", ""],
  ])("should describe %s to %s as %s", (original, key, text) => {
    expect(describeDistance(original, key)).toBe(text);
  });
});

describe("describePreview", () => {
  it("should name the capo that gets a guitarist there from the page as it is", () => {
    expect(describePreview("D", "F")).toBe("3 half steps up from D, or play D with capo 3.");
  });

  it("should leave the capo out when the key is below the original or the same", () => {
    expect(describePreview("G", "E")).toBe("3 half steps down from G.");
    expect(describePreview("G", "G")).toBe("The key the chart is written in.");
  });
});

describe("getOtherSpelling", () => {
  it("should only name a second spelling where charts use one", () => {
    expect(getOtherSpelling("F#")).toBe("Gb");
    expect(getOtherSpelling("G")).toBeUndefined();
  });
});
