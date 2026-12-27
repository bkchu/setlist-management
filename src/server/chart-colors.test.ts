import { describe, expect, it } from "vitest";
import { findPatches, isLightPrint, sampleChordColors, traceHandwriting } from "./chart-colors";
import type { Pixels } from "./chart-colors";

type Color = [red: number, green: number, blue: number];
type Box = [left: number, top: number, right: number, bottom: number];

const BLACK: Color = [20, 20, 20];
const BLUE: Color = [30, 120, 240];
const RED: Color = [180, 40, 40];

/** Makes a white page with filled boxes on it. */
function drawPage(shapes: Array<{ box: Box; color: Color }>): Pixels {
  const [width, height] = [200, 100];
  const data = new Uint8Array(width * height * 4).fill(255);

  shapes.forEach(({ box: [left, top, right, bottom], color }) => {
    for (let row = top; row < bottom; row += 1) {
      for (let column = left; column < right; column += 1) {
        data.set(color, (row * width + column) * 4);
      }
    }
  });

  return { width, height, data };
}

const covers = (boxes: Box[], column: number, row: number) =>
  boxes.some(
    ([left, top, right, bottom]) =>
      column >= left && column < right && row >= top && row < bottom,
  );

describe("traceHandwriting", () => {
  const penStroke: Box = [60, 20, 64, 60];
  const lyric: Box = [80, 50, 120, 60];
  const around: Box = [50, 20, 120, 60];

  it("should cover every part of a colored stroke and leave print beside it alone", () => {
    const page = drawPage([
      { box: lyric, color: BLACK },
      { box: penStroke, color: BLUE },
    ]);
    const traced = traceHandwriting(page, around);

    for (let row = 20; row < 60; row += 1) {
      expect(covers(traced, 60, row) && covers(traced, 63, row)).toBe(true);
    }

    expect(covers(traced, 90, 55)).toBe(false);
  });

  it("should keep the print a colored stroke touches", () => {
    const touching: Box = [62, 50, 100, 60];
    const page = drawPage([
      { box: penStroke, color: BLUE },
      { box: touching, color: BLACK },
    ]);
    const traced = traceHandwriting(page, around);

    expect(covers(traced, 61, 40)).toBe(true);
    expect(covers(traced, 66, 55)).toBe(false);
  });

  it("should keep thin gray print that a JPEG tinted with the pen's color", () => {
    const tintedLetter: Box = [68, 30, 71, 50];
    const page = drawPage([
      { box: penStroke, color: BLUE },
      { box: tintedLetter, color: [70, 95, 130] },
    ]);
    const traced = traceHandwriting(page, around);

    expect(covers(traced, 61, 40)).toBe(true);
    expect(covers(traced, 69, 40)).toBe(false);
  });

  it("should keep print in another color that only reaches the edge of the box", () => {
    const redPrint: Box = [58, 10, 100, 17];
    const page = drawPage([
      { box: penStroke, color: BLUE },
      { box: redPrint, color: RED },
    ]);

    const traced = traceHandwriting(page, around);

    expect(covers(traced, 61, 40)).toBe(true);
    expect(covers(traced, 62, 16)).toBe(false);
  });

  it("should still cover the pen where there is more red print than ink", () => {
    const page = drawPage([
      { box: penStroke, color: BLUE },
      { box: [68, 30, 100, 50], color: RED },
    ]);

    expect(covers(traceHandwriting(page, around), 61, 40)).toBe(true);
  });

  it("should follow a marker that fills most of its box", () => {
    const marker: Box = [55, 22, 115, 58];
    const traced = traceHandwriting(drawPage([{ box: marker, color: BLUE }]), around);

    expect(covers(traced, 56, 23) && covers(traced, 85, 40) && covers(traced, 114, 57)).toBe(true);
  });

  it("should return the whole box for a highlighter, which is too light to follow", () => {
    const page = drawPage([
      { box: around, color: [255, 250, 120] },
      { box: lyric, color: BLACK },
    ]);

    expect(traceHandwriting(page, around)).toHaveLength(1);
  });

  it("should return the whole box for a black pen, which can't be told from print", () => {
    const page = drawPage([{ box: penStroke, color: BLACK }]);

    expect(traceHandwriting(page, around)).toEqual([[44, 14, 126, 66]]);
  });
});

describe("traceHandwriting beside lyrics", () => {
  it("should not reach into the lyrics above and below a black pen", () => {
    const traced = traceHandwriting(
      drawPage([
        { box: [60, 22, 64, 58], color: BLACK },
        { box: [50, 5, 110, 17], color: BLACK },
        { box: [50, 63, 110, 75], color: BLACK },
      ]),
      [50, 20, 120, 60],
    );

    expect(traced).toEqual([[44, 17, 126, 63]]);
  });
});

describe("isLightPrint", () => {
  it.each([
    ["thin", 3, true],
    ["thick", 6, false],
  ])("should tell from %s strokes whether chords are in regular type", (_name, thickness, isLight) => {
    const letter: Box = [40, 30, 40 + thickness, 70];

    expect(isLightPrint(drawPage([{ box: letter, color: BLACK }]), [[36, 28, 60, 72]])).toBe(isLight);
  });

  it("should draw chords bold when there is no ink to measure", () => {
    expect(isLightPrint(drawPage([]), [[36, 28, 60, 72]])).toBe(false);
  });
});

describe("findPatches", () => {
  const GREY: Color = [235, 235, 242];
  const lefts = [20, 70, 120, 165];
  const boxes = lefts.map((left): Box => [left, 40, left + 10, 60]);
  const patches = lefts.map((left) => ({
    box: [left - 6, 34, left + 16, 66] as Box,
    color: GREY,
  }));
  const names = boxes.map(([left, top, , bottom]) => ({
    box: [left + 2, top, left + 5, bottom] as Box,
    color: BLACK,
  }));

  it("should find the whole patch each chord is printed on", () => {
    findPatches(drawPage([...patches, ...names]), boxes).forEach((patch, index) => {
      const [left, top, right, bottom] = patch?.box ?? boxes[index];

      expect(patch?.page).toEqual([255, 255, 255]);
      expect(left).toBeLessThanOrEqual(lefts[index] - 6);
      expect(top).toBeLessThanOrEqual(34);
      expect(right).toBeGreaterThanOrEqual(lefts[index] + 16);
      expect(bottom).toBeGreaterThanOrEqual(66);
    });
  });

  it("should not take a patch that a lyric runs into, because covering it would cut the lyric", () => {
    const lyric = { box: [18, 63, 36, 75] as Box, color: BLACK };
    const [cut, ...others] = findPatches(drawPage([...patches, ...names, lyric]), boxes);

    expect(cut).toBeUndefined();
    expect(others.every(Boolean)).toBe(true);
  });

  it("should leave chords on the page itself, and a highlight or two, alone", () => {
    expect(findPatches(drawPage(names), boxes).some(Boolean)).toBe(false);
    expect(findPatches(drawPage([patches[0], ...names]), boxes).some(Boolean)).toBe(false);
  });
});

describe("sampleChordColors", () => {
  it("should find the paper and the ink of a chord", () => {
    const page = drawPage([{ box: [50, 40, 60, 60], color: BLUE }]);

    expect(sampleChordColors(page, [48, 38, 62, 62])).toEqual({
      paper: "#ffffff",
      ink: "#1e78f0",
      hasInk: true,
    });
  });

  it("should say when a box holds blank paper", () => {
    expect(sampleChordColors(drawPage([]), [48, 38, 62, 62]).hasInk).toBe(false);
  });
});
