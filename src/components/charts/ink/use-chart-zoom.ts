import { useCallback, useEffect, useRef, useState } from "react";
import type { MutableRefObject } from "react";
import { ZOOM_REST, isDoubleTap, stepZoom, zoomTransform } from "./zoom";
import type { ZoomFrame, ZoomState, ZoomTap } from "./zoom";

interface UseChartZoomOptions {
  /** The element that holds every slide; touches that start outside it never zoom. */
  root: HTMLElement | undefined;
  slideIndex: number;
  /** While a finger draws, one finger never pans and a double tap never resets. */
  fingerDrawsRef: MutableRefObject<boolean>;
}

interface ZoomParts {
  viewport: HTMLElement;
  content: HTMLElement;
}

/** The fingers holding the chart at the last touch event: which ones, their midpoint in the viewport, and how far apart they are. */
interface Grip {
  ids: string;
  pointX: number;
  pointY: number;
  spread: number;
  frame: ZoomFrame;
}

type StylusAwareTouch = Touch & { touchType?: string };

/** The strip at the bottom of the viewer that the palette, its pills and the notes bar cover, which a chart at rest stays clear of. */
const CHART_BOTTOM_INSET = 118;
const TAP_MS = 300;
const TAP_SLOP = 10;
const VIEWPORT = "[data-zoom-viewport]";
const CONTENT = "[data-zoom-content]";
const EASED = "data-zoom-eased";

/** Returns up to two fingers that are on the slides, or none while a stylus is down, so a resting palm cannot move the chart under the pen. */
function readFingers(eventArgs: TouchEvent, root: HTMLElement): Touch[] {
  const touches: StylusAwareTouch[] = Array.from(eventArgs.touches);

  if (touches.some((touch) => touch.touchType === "stylus")) {
    return [];
  }

  return touches
    .filter((touch) => touch.target instanceof Node && root.contains(touch.target))
    .slice(0, 2);
}

/** Measures where the layout rests a chart inside its slide, to the fraction of a pixel, by reading it with its zoom taken off for a moment. */
function measureFrame({ viewport, content }: ZoomParts): ZoomFrame {
  const zoomed = content.style.transform;

  // An easing snap back would be read mid-flight; with the easing off the box is the resting one at once.
  content.removeAttribute(EASED);
  content.style.removeProperty("transform");

  const outer = viewport.getBoundingClientRect();
  const inner = content.getBoundingClientRect();

  content.style.setProperty("transform", zoomed);

  return {
    viewportWidth: outer.width,
    viewportHeight: outer.height - CHART_BOTTOM_INSET,
    restLeft: inner.left - outer.left,
    restTop: inner.top - outer.top,
    contentWidth: inner.width,
    contentHeight: inner.height,
  };
}

/** Describes the fingers on the chart in viewport coordinates. */
function toGrip(fingers: Touch[], viewport: HTMLElement, frame: ZoomFrame): Grip {
  const rect = viewport.getBoundingClientRect();
  const [first, second = first] = fingers;

  return {
    ids: fingers.map((finger) => finger.identifier).join(","),
    pointX: (first.clientX + second.clientX) / 2 - rect.left,
    pointY: (first.clientY + second.clientY) / 2 - rect.top,
    spread: Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY),
    frame,
  };
}

/** Returns the zoom after the same fingers moved from one grip to the next. */
function followGrip(state: ZoomState, previous: Grip, next: Grip): ZoomState {
  const panned = stepZoom(state, next.frame, {
    kind: "pan",
    deltaX: next.pointX - previous.pointX,
    deltaY: next.pointY - previous.pointY,
  });

  if (previous.spread === 0 || next.spread === 0) {
    return panned;
  }

  return stepZoom(panned, next.frame, {
    kind: "pinch",
    factor: next.spread / previous.spread,
    pointX: next.pointX,
    pointY: next.pointY,
  });
}

/** Returns the tap a touch event completes, if one lone finger came down and lifted quickly without moving. */
function readTap(eventArgs: TouchEvent, start: ZoomTap | undefined): ZoomTap | undefined {
  const touch: StylusAwareTouch | undefined = eventArgs.changedTouches[0];

  if (!touch || touch.touchType === "stylus") {
    return undefined;
  }

  const tap = { time: eventArgs.timeStamp, pointX: touch.clientX, pointY: touch.clientY };

  if (eventArgs.type === "touchstart") {
    return eventArgs.touches.length === 1 ? tap : undefined;
  }

  const isTap =
    start !== undefined &&
    eventArgs.touches.length === 0 &&
    tap.time - start.time <= TAP_MS &&
    Math.hypot(tap.pointX - start.pointX, tap.pointY - start.pointY) <= TAP_SLOP;

  return isTap ? tap : undefined;
}

/** Stops Safari's own pinch from zooming the whole page. */
function blockNativeGesture(eventArgs: Event): void {
  eventArgs.preventDefault();
}

/** Lets two fingers pinch and pan the chart on the current slide, and one finger pan it once zoomed, writing the transform straight to the element while fingers are down. */
function useChartZoom({ root, slideIndex, fingerDrawsRef }: UseChartZoomOptions) {
  const [scale, setScale] = useState(1);
  const live = useRef<ZoomState>(ZOOM_REST);
  const grip = useRef<Grip | null>(null);
  const tapStart = useRef<ZoomTap | undefined>(undefined);
  const lastTap = useRef<ZoomTap | undefined>(undefined);
  const slideIndexRef = useRef(slideIndex);

  slideIndexRef.current = slideIndex;

  /** Finds the current slide's scroll area and the chart inside it. */
  const findParts = useCallback((): ZoomParts | null => {
    const viewport = root?.querySelectorAll<HTMLElement>(VIEWPORT)[slideIndexRef.current];
    const content = viewport?.querySelector<HTMLElement>(CONTENT);

    return viewport && content ? { viewport, content } : null;
  }, [root]);

  /** Puts a zoom on screen without a React render. */
  const show = useCallback(
    (next: ZoomState, isEased: boolean) => {
      const content = findParts()?.content;

      live.current = next;
      content?.toggleAttribute(EASED, isEased);
      content?.style.setProperty("transform", zoomTransform(next));
    },
    [findParts],
  );

  /** Puts every chart back at 1x. */
  const reset = useCallback(() => {
    grip.current = null;
    live.current = ZOOM_REST;
    root?.querySelectorAll<HTMLElement>(CONTENT).forEach((content) => {
      content.toggleAttribute(EASED, true);
      content.style.removeProperty("will-change");
      content.style.removeProperty("transform");
    });
    setScale(1);
  }, [root]);

  /** Ends a gesture: snaps a barely zoomed chart back to rest and tells React where the chart ended up. */
  const release = useCallback(() => {
    const held = grip.current;

    if (!held) {
      return;
    }

    const settled = stepZoom(live.current, held.frame, { kind: "release" });

    grip.current = null;
    // A promoted layer keeps the bitmap it was given at the old size; dropping the hint makes Safari paint the chart again, sharp, at the new zoom.
    findParts()?.content.style.removeProperty("will-change");
    show(settled, settled.scale !== live.current.scale);
    setScale(settled.scale);
  }, [findParts, show]);

  /** Resets the zoom on a second quick finger tap in the same place. */
  const trackTap = useCallback(
    (eventArgs: TouchEvent) => {
      const tap = readTap(eventArgs, tapStart.current);

      if (eventArgs.type === "touchstart") {
        tapStart.current = tap;

        return;
      }

      tapStart.current = undefined;

      if (!tap) {
        return;
      }

      const isSecondTap = isDoubleTap(lastTap.current, tap);

      lastTap.current = isSecondTap ? undefined : tap;

      if (isSecondTap && !fingerDrawsRef.current && live.current.scale > 1) {
        reset();
      }
    },
    [fingerDrawsRef, reset],
  );

  /** Reads the fingers on every touch event and moves the chart with them. */
  const handleTouch = useCallback(
    (eventArgs: TouchEvent) => {
      const parts = findParts();
      const fingers = parts && root ? readFingers(eventArgs, root) : [];
      const canOneFingerPan = live.current.scale > 1 && !fingerDrawsRef.current;

      if (eventArgs.type !== "touchmove") {
        trackTap(eventArgs);
      }

      if (!parts || fingers.length === 0 || (fingers.length === 1 && !canOneFingerPan)) {
        release();

        return;
      }

      const previous = grip.current;
      const next = toGrip(fingers, parts.viewport, previous?.frame ?? measureFrame(parts));

      grip.current = next;

      if (eventArgs.type === "touchmove" && eventArgs.cancelable) {
        eventArgs.preventDefault();
      }

      if (!previous) {
        parts.content.style.setProperty("will-change", "transform");
      }

      if (previous?.ids === next.ids) {
        show(followGrip(live.current, previous, next), false);
      }
    },
    [findParts, root, fingerDrawsRef, trackTap, release, show],
  );

  useEffect(() => {
    if (!root) {
      return;
    }

    // React and the browser register touch listeners as passive by default, and only a non-passive one can stop Safari scrolling and zooming the page.
    const active = { passive: false };
    const touchEvents = ["touchstart", "touchmove", "touchend", "touchcancel"] as const;
    const gestureEvents = ["gesturestart", "gesturechange"];

    touchEvents.forEach((name) => root.addEventListener(name, handleTouch, active));
    gestureEvents.forEach((name) => root.addEventListener(name, blockNativeGesture, active));

    return () => {
      touchEvents.forEach((name) => root.removeEventListener(name, handleTouch));
      gestureEvents.forEach((name) => root.removeEventListener(name, blockNativeGesture));
    };
  }, [root, handleTouch]);

  useEffect(() => {
    reset();
    window.addEventListener("resize", reset);

    return () => window.removeEventListener("resize", reset);
  }, [reset, slideIndex]);

  /** Says whether a touch or mouse press must not start a carousel swipe: the chart is zoomed in, or two fingers came down at once. */
  const holdsSwipe = useCallback(
    (eventArgs: MouseEvent | TouchEvent) =>
      live.current.scale > 1 || ("touches" in eventArgs && eventArgs.touches.length >= 2),
    [],
  );

  return { scale, reset, holdsSwipe };
}

export { CHART_BOTTOM_INSET, useChartZoom };
