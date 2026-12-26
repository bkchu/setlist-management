import { describe, expect, it } from "vitest";
import { sampleChordColors, traceHandwriting } from "./chart-colors";
import type { Pixels } from "./chart-colors";

type Color = [red: number, green: number, blue: number];
type Box = [left: number, top: number, right: number, bottom: number];

const BLACK: Color = [20, 20, 20];
const BLUE: Color = [30, 120, 240];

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

  it("should return the whole box for a black pen, which can't be told from print", () => {
    const page = drawPage([{ box: penStroke, color: BLACK }]);

    expect(traceHandwriting(page, around)).toEqual([around]);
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
