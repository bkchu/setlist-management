/** How far a chart is zoomed and how far it has moved, in screen pixels, from where the layout rests it. */
interface ZoomState {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** The area a chart may fill, and where the layout rests the chart inside it at 1x, in screen pixels. */
interface ZoomFrame {
  viewportWidth: number;
  viewportHeight: number;
  restLeft: number;
  restTop: number;
  contentWidth: number;
  contentHeight: number;
}

type ZoomStep =
  | { kind: "pinch"; factor: number; pointX: number; pointY: number }
  | { kind: "pan"; deltaX: number; deltaY: number }
  | { kind: "release" }
  | { kind: "reset" };

/** Where and when one finger tap ended. */
interface ZoomTap {
  time: number;
  pointX: number;
  pointY: number;
}

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const SNAP_BELOW = 1.05;
const DOUBLE_TAP_MS = 300;
const DOUBLE_TAP_REACH = 40;
const ZOOM_REST: ZoomState = { scale: 1, offsetX: 0, offsetY: 0 };

/** Keeps a number inside a range. */
function clamp(value: number, low: number, high: number): number {
  return Math.min(Math.max(value, low), high);
}

/** Returns the offset on one axis that leaves no gap beside a chart larger than the viewport, and holds a smaller chart where the layout rests it. */
function clampAxis(
  offset: number,
  scale: number,
  rest: number,
  contentSize: number,
  viewportSize: number,
): number {
  const size = contentSize * scale;

  if (size > viewportSize) {
    return clamp(rest + offset, viewportSize - size, 0) - rest;
  }

  const slack = viewportSize - contentSize;
  const anchor = slack > 0 ? clamp(rest / slack, 0, 1) : 0.5;

  return anchor * (viewportSize - size) - rest;
}

/** Limits a zoom to 1x through 4x and pulls its offset back inside the frame. */
function clampZoom(state: ZoomState, frame: ZoomFrame): ZoomState {
  const scale = clamp(state.scale, MIN_ZOOM, MAX_ZOOM);

  return {
    scale,
    offsetX: clampAxis(
      state.offsetX,
      scale,
      frame.restLeft,
      frame.contentWidth,
      frame.viewportWidth,
    ),
    offsetY: clampAxis(
      state.offsetY,
      scale,
      frame.restTop,
      frame.contentHeight,
      frame.viewportHeight,
    ),
  };
}

/** Scales around a viewport point so the part of the chart under that point stays under it. */
function pinch(
  state: ZoomState,
  factor: number,
  pointX: number,
  pointY: number,
  frame: ZoomFrame,
): ZoomState {
  const scale = clamp(state.scale * factor, MIN_ZOOM, MAX_ZOOM);
  const ratio = scale / state.scale;

  return {
    scale,
    offsetX: pointX - frame.restLeft - (pointX - frame.restLeft - state.offsetX) * ratio,
    offsetY: pointY - frame.restTop - (pointY - frame.restTop - state.offsetY) * ratio,
  };
}

/** Returns the zoom after one gesture step, always inside the frame; lifting the fingers just above 1x goes back to rest. */
function stepZoom(state: ZoomState, frame: ZoomFrame, step: ZoomStep): ZoomState {
  if (step.kind === "reset" || (step.kind === "release" && state.scale < SNAP_BELOW)) {
    return ZOOM_REST;
  }

  if (step.kind === "pinch") {
    return clampZoom(pinch(state, step.factor, step.pointX, step.pointY, frame), frame);
  }

  if (step.kind === "pan") {
    return clampZoom(
      { ...state, offsetX: state.offsetX + step.deltaX, offsetY: state.offsetY + step.deltaY },
      frame,
    );
  }

  return clampZoom(state, frame);
}

/** Returns the CSS transform for a zoom, for an element whose transform origin is its top left corner. */
function zoomTransform(state: ZoomState): string {
  if (state.scale === 1 && state.offsetX === 0 && state.offsetY === 0) {
    return "";
  }

  return `translate(${state.offsetX}px, ${state.offsetY}px) scale(${state.scale})`;
}

/** Says whether a tap follows the one before it closely enough in time and place to be a double tap. */
function isDoubleTap(previous: ZoomTap | undefined, tap: ZoomTap): boolean {
  if (!previous) {
    return false;
  }

  const elapsed = tap.time - previous.time;
  const distance = Math.hypot(tap.pointX - previous.pointX, tap.pointY - previous.pointY);

  return elapsed >= 0 && elapsed <= DOUBLE_TAP_MS && distance <= DOUBLE_TAP_REACH;
}

export { MAX_ZOOM, ZOOM_REST, isDoubleTap, stepZoom, zoomTransform };
export type { ZoomFrame, ZoomState, ZoomStep, ZoomTap };
