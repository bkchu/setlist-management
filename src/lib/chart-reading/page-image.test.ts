import { describe, expect, it } from "vitest";
import { fitPage } from "./page-image";

const countTiles = ({ width, height }: { width: number; height: number }) =>
  Math.ceil(width / 28) * Math.ceil(height / 28);

describe("fitPage", () => {
  it("should leave a page alone that is small enough", () => {
    expect(fitPage({ width: 1000, height: 1400 })).toEqual({ width: 1000, height: 1400 });
  });

  it.each([
    ["a phone photo", { width: 3024, height: 4032 }],
    ["a letter page", { width: 1991, height: 2576 }],
    ["a long screenshot", { width: 800, height: 9000 }],
    ["a wide scan", { width: 6000, height: 1200 }],
  ])("should shrink %s to the limits without changing its shape", (_name, page) => {
    const fitted = fitPage(page);

    expect(Math.max(fitted.width, fitted.height)).toBeLessThanOrEqual(2576);
    expect(countTiles(fitted)).toBeLessThanOrEqual(4784);
    expect(fitted.width / fitted.height).toBeCloseTo(page.width / page.height, 1);
  });
});
