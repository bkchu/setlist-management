import { describe, expect, it } from "vitest";
import {
  MAX_ZOOM,
  ZOOM_REST,
  isDoubleTap,
  stepZoom,
  zoomTransform,
} from "@/components/charts/ink/zoom";
import type { ZoomFrame, ZoomState } from "@/components/charts/ink/zoom";

/** A portrait chart resting centered across the viewport and against its top, with room left on every other side. */
const FRAME: ZoomFrame = {
  viewportWidth: 800,
  viewportHeight: 1000,
  restLeft: 100,
  restTop: 0,
  contentWidth: 600,
  contentHeight: 800,
};

/** Returns where a point of the chart, given in chart pixels at 1x, sits in the viewport. */
function toViewport(state: ZoomState, chartX: number, chartY: number): [number, number] {
  return [
    FRAME.restLeft + state.offsetX + chartX * state.scale,
    FRAME.restTop + state.offsetY + chartY * state.scale,
  ];
}

/** Returns the chart's edges in the viewport as left, top, right, bottom. */
function edges(state: ZoomState): [number, number, number, number] {
  return [
    ...toViewport(state, 0, 0),
    ...toViewport(state, FRAME.contentWidth, FRAME.contentHeight),
  ];
}

describe("chart zoom", () => {
  it("should keep the chart point under the fingers under them while pinching", () => {
    const zoomed = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 2, pointX: 400, pointY: 500 });
    const [beforeX, beforeY] = [(400 - FRAME.restLeft) / 1, (500 - FRAME.restTop) / 1];

    expect(zoomed.scale).toBe(2);
    expect(toViewport(zoomed, beforeX, beforeY)).toEqual([400, 500]);

    const further = stepZoom(zoomed, FRAME, { kind: "pinch", factor: 1.5, pointX: 300, pointY: 620 });
    const chartX = (300 - FRAME.restLeft - zoomed.offsetX) / zoomed.scale;
    const chartY = (620 - FRAME.restTop - zoomed.offsetY) / zoomed.scale;
    const [afterX, afterY] = toViewport(further, chartX, chartY);

    expect(further.scale).toBe(3);
    expect(afterX).toBeCloseTo(300);
    expect(afterY).toBeCloseTo(620);
  });

  it("should stop zooming in at 4x and out at 1x", () => {
    const zoomedIn = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 9, pointX: 400, pointY: 400 });
    const zoomedOut = stepZoom(zoomedIn, FRAME, { kind: "pinch", factor: 0.01, pointX: 400, pointY: 400 });

    expect(zoomedIn.scale).toBe(MAX_ZOOM);
    expect(zoomedOut).toEqual(ZOOM_REST);
  });

  it("should not let a pan open a gap beside a chart larger than the viewport", () => {
    const zoomed = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 3, pointX: 400, pointY: 400 });
    const farRightDown = stepZoom(zoomed, FRAME, { kind: "pan", deltaX: 9999, deltaY: 9999 });
    const farLeftUp = stepZoom(zoomed, FRAME, { kind: "pan", deltaX: -9999, deltaY: -9999 });

    expect(edges(farRightDown).slice(0, 2)).toEqual([0, 0]);
    expect(edges(farLeftUp).slice(2)).toEqual([FRAME.viewportWidth, FRAME.viewportHeight]);
  });

  it("should move the chart by the pan distance when nothing is in the way", () => {
    const zoomed = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 3, pointX: 400, pointY: 400 });
    const panned = stepZoom(zoomed, FRAME, { kind: "pan", deltaX: -30, deltaY: 45 });

    expect(panned.offsetX - zoomed.offsetX).toBeCloseTo(-30);
    expect(panned.offsetY - zoomed.offsetY).toBeCloseTo(45);
  });

  it("should hold the chart where the layout rests it on an axis where it is still smaller than the viewport", () => {
    const zoomed = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 1.2, pointX: 150, pointY: 700 });
    const dragged = stepZoom(zoomed, FRAME, { kind: "pan", deltaX: 500, deltaY: 500 });
    const [left, top, right] = edges(dragged);

    expect(left).toBeCloseTo(FRAME.viewportWidth - right);
    expect(top).toBeCloseTo(0);
  });

  it("should snap back to rest when the fingers lift below 1.05x", () => {
    const barely = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 1.04, pointX: 200, pointY: 200 });
    const clearly = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 1.06, pointX: 200, pointY: 200 });

    expect(stepZoom(barely, FRAME, { kind: "release" })).toEqual(ZOOM_REST);
    expect(stepZoom(clearly, FRAME, { kind: "release" }).scale).toBeCloseTo(1.06);
  });

  it("should go back to rest from any zoom on reset", () => {
    const zoomed = stepZoom(ZOOM_REST, FRAME, { kind: "pinch", factor: 3, pointX: 700, pointY: 900 });

    expect(stepZoom(zoomed, FRAME, { kind: "reset" })).toEqual(ZOOM_REST);
  });

  it("should leave a chart at rest with no transform, so nothing is scaled or promoted at 1x", () => {
    expect(zoomTransform(ZOOM_REST)).toBe("");
    expect(zoomTransform({ scale: 2, offsetX: -10, offsetY: 5 })).toBe(
      "translate(-10px, 5px) scale(2)",
    );
  });

  it("should treat two quick taps in one place as a double tap, and nothing slower or farther apart", () => {
    const first = { time: 1000, pointX: 200, pointY: 300 };

    expect(isDoubleTap(first, { time: 1200, pointX: 210, pointY: 295 })).toBe(true);
    expect(isDoubleTap(first, { time: 1500, pointX: 200, pointY: 300 })).toBe(false);
    expect(isDoubleTap(first, { time: 1200, pointX: 320, pointY: 300 })).toBe(false);
    expect(isDoubleTap(undefined, first)).toBe(false);
  });
});
