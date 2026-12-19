import { getStroke } from "perfect-freehand";
import { MAX_INK_POINTS_PER_STROKE } from "@/lib/limits";
import type { InkPoint, InkStroke } from "./ink-types";

/** Rounds a number to the given count of decimals. */
function roundTo(value: number, decimals: number): number {
  const scale = 10 ** decimals;

  return Math.round(value * scale) / scale;
}

/**
 * Makes a finished stroke's points fit to save: evenly thinned to the most the server takes, and rounded to a hundredth of a page unit.
 * Returns undefined when a coordinate is not a finite number, which a page measured at zero width produces.
 */
function fitPoints(points: InkPoint[]): InkPoint[] | undefined {
  if (points.length === 0 || !points.every((point) => point.every(Number.isFinite))) {
    return undefined;
  }

  const count = Math.min(points.length, MAX_INK_POINTS_PER_STROKE);
  const step = Math.max(1, (points.length - 1) / (MAX_INK_POINTS_PER_STROKE - 1));

  return Array.from({ length: count }, (_unused, index) => {
    const [pointX, pointY, pressure] = points[Math.round(index * step)];

    return [roundTo(pointX, 2), roundTo(pointY, 2), roundTo(pressure, 3)];
  });
}

/** Turns a perfect-freehand outline into a closed SVG path. */
function outlineToPath(outline: number[][]): string {
  if (outline.length < 2) {
    return "";
  }

  const commands = outline.map(([pointX, pointY], index) => {
    const [nextX, nextY] = outline[(index + 1) % outline.length];

    return `${pointX.toFixed(2)},${pointY.toFixed(2)} ${((pointX + nextX) / 2).toFixed(2)},${((pointY + nextY) / 2).toFixed(2)}`;
  });

  return `M ${outline[0][0].toFixed(2)},${outline[0][1].toFixed(2)} Q ${commands.join(" ")} Z`;
}

/** Builds the filled path for a pen stroke; `isComplete` tapers the end once the pen has lifted. */
function penPath(stroke: Pick<InkStroke, "points" | "size" | "hasPressure">, isComplete: boolean): string {
  const outline = getStroke(stroke.points, {
    size: stroke.size,
    thinning: stroke.hasPressure ? 0.55 : 0.35,
    smoothing: 0.5,
    streamline: 0.3,
    simulatePressure: !stroke.hasPressure,
    last: isComplete,
  });

  return outlineToPath(outline);
}

/** Builds the centre line for a highlighter stroke, drawn as one wide stroke so overlaps do not darken. */
function highlighterPath(stroke: Pick<InkStroke, "points">): string {
  const [first, ...rest] = stroke.points;

  if (!first) {
    return "";
  }

  const lines = rest.map(([pointX, pointY]) => `L ${pointX.toFixed(2)},${pointY.toFixed(2)}`);

  return `M ${first[0].toFixed(2)},${first[1].toFixed(2)} ${lines.join(" ")} l 0.01,0`;
}

export { fitPoints, highlighterPath, penPath };
