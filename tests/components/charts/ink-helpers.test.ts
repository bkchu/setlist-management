import { beforeEach, describe, expect, it } from "vitest";
import {
  describeInkLoss,
  describeSetInkElsewhere,
} from "@/components/charts/ink/ink-copy";
import {
  clearPrototypeInk,
  hasSeenPen,
  readFingerDraws,
  readInkSettings,
  saveFingerDraws,
  saveInkSettings,
} from "@/components/charts/ink/ink-device";
import { canHoldInk, createInkId } from "@/components/charts/ink/ink-id";
import { fitPoints } from "@/components/charts/ink/ink-path";
import type { InkPoint } from "@/components/charts/ink/ink-types";

describe("ink copy", () => {
  it("should say nothing about ink when a chart has none", () => {
    expect(describeInkLoss(undefined)).toBeUndefined();
    expect(
      describeInkLoss({ strokeCount: 0, setlistCount: 0 }),
    ).toBeUndefined();
  });

  it("should say that markings go with a deleted file, and for how many setlists", () => {
    expect(describeInkLoss({ strokeCount: 14, setlistCount: 2 })).toBe(
      "It has markings, including some for 2 setlists. They'll be deleted too.",
    );
    expect(describeInkLoss({ strokeCount: 3, setlistCount: 1 })).toBe(
      "It has markings, including some for 1 setlist. They'll be deleted too.",
    );
    expect(describeInkLoss({ strokeCount: 1, setlistCount: 0 })).toBe(
      "It has markings. They'll be deleted too.",
    );
  });

  it("should name the keys of the other charts that carry this set's markings", () => {
    expect(describeSetInkElsewhere([])).toBeUndefined();
    expect(describeSetInkElsewhere(["D"])).toBe(
      "This set's markings are on the D chart",
    );
    expect(describeSetInkElsewhere(["D", "D", "E"])).toBe(
      "This set's markings are on the D and E charts",
    );
    expect(describeSetInkElsewhere([null])).toBe(
      "This set's markings are on another chart",
    );
  });
});

describe("ink ids", () => {
  it("should make a different uuid each time", () => {
    const ids = Array.from({ length: 50 }, createInkId);

    expect(new Set(ids).size).toBe(50);
    ids.forEach((inkId) =>
      expect(inkId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
      ),
    );
  });

  it("should allow ink on a saved chart file only", () => {
    expect(canHoldInk("0b0e8a0e-4b1f-4f0e-9d53-0d0f3c2b1a00")).toBe(true);
    expect(canHoldInk("temp-organizations/1/chart.pdf")).toBe(false);
    expect(canHoldInk("fixture-file-G-0")).toBe(false);
  });
});

describe("fitPoints", () => {
  it("should round a short stroke and keep every point", () => {
    expect(fitPoints([[1.23456, 7.891, 0.44449]])).toEqual([
      [1.23, 7.89, 0.444],
    ]);
  });

  it("should thin a long stroke to the most the server takes, keeping both ends", () => {
    const points = Array.from(
      { length: 12_345 },
      (_unused, index): InkPoint => [index, index, 0.5],
    );
    const fitted = fitPoints(points) ?? [];

    expect(fitted).toHaveLength(5000);
    expect(fitted[0]).toEqual([0, 0, 0.5]);
    expect(fitted[4999]).toEqual([12_344, 12_344, 0.5]);
  });

  it("should refuse a stroke with a coordinate that is not a finite number", () => {
    expect(fitPoints([[1, Number.NaN, 0.5]])).toBeUndefined();
    expect(fitPoints([[Number.POSITIVE_INFINITY, 2, 0.5]])).toBeUndefined();
    expect(fitPoints([])).toBeUndefined();
  });
});

describe("ink on this device", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("should remember the tool, pen size and color", () => {
    expect(readInkSettings()).toEqual({
      tool: "pen",
      color: "#d92d20",
      penSize: 4.5,
    });

    saveInkSettings({ tool: "highlighter", color: "#1d4ed8", penSize: 8 });

    expect(readInkSettings()).toEqual({
      tool: "highlighter",
      color: "#1d4ed8",
      penSize: 8,
    });
  });

  it("should open with the last drawing tool, not the eraser", () => {
    saveInkSettings({ tool: "highlighter", color: "#1d4ed8", penSize: 8 });
    saveInkSettings({ tool: "eraser", color: "#15803d", penSize: 2.4 });

    expect(readInkSettings()).toEqual({
      tool: "highlighter",
      color: "#15803d",
      penSize: 2.4,
    });
  });

  it("should fall back to the defaults for stored values that are no longer offered", () => {
    window.localStorage.setItem(
      "chart-ink:settings",
      '{"tool":"brush","color":"#000000","penSize":99}',
    );

    expect(readInkSettings()).toEqual({
      tool: "pen",
      color: "#d92d20",
      penSize: 4.5,
    });

    window.localStorage.setItem("chart-ink:settings", "not json");

    expect(readInkSettings()).toEqual({
      tool: "pen",
      color: "#d92d20",
      penSize: 4.5,
    });
  });

  it("should delete the prototype's ink and keep its pen-seen flag under the new name", () => {
    window.localStorage.setItem(
      "ink-prototype:organizations/1/chart.pdf#1",
      "[]",
    );
    window.localStorage.setItem("ink-prototype:pen-seen", "1");
    window.localStorage.setItem("unrelated", "kept");

    expect(hasSeenPen()).toBe(false);

    clearPrototypeInk();

    expect(hasSeenPen()).toBe(true);
    expect(Object.keys(window.localStorage).sort()).toEqual([
      "chart-ink:pen-seen",
      "unrelated",
    ]);
  });

  it("should keep finger drawing off until it is switched on, and remember the switch", () => {
    expect(readFingerDraws()).toBe(false);

    saveFingerDraws(true);
    expect(readFingerDraws()).toBe(true);

    saveFingerDraws(false);
    expect(readFingerDraws()).toBe(false);
  });
});
