import { useEffect, useRef, useState } from "react";
import { createInkId } from "./ink-id";
import { isStylusTouch } from "./ink-input";
import { highlighterPath, penPath } from "./ink-path";
import { HIGHLIGHTER_OPACITY, HIGHLIGHTER_SIZE, PAGE_UNITS } from "./ink-types";
import type { InkPoint, InkSettings, InkStroke } from "./ink-types";

interface InkLayerProps {
  strokes: InkStroke[];
  settings: InkSettings;
  /** Lets a finger or mouse draw; a pen always draws. */
  fingerDraws: boolean;
  isHidden: boolean;
  /** While the palette is open, ink outside the layer being edited fades and the eraser leaves it alone. */
  isEditing: boolean;
  /** The layer being edited: a setlist's id, or undefined for ink that stays on the chart. */
  activeSetlistId: string | undefined;
  onAddStroke: (stroke: InkStroke) => void;
  onEraseStroke: (strokeId: string) => void;
  onPenSeen: () => void;
}

const ERASER_REACH = 10;
const FADED = 0.28;

/** Draws one saved stroke. */
function StrokePath({ stroke, isFaded }: { stroke: InkStroke; isFaded: boolean }) {
  const opacity = isFaded ? stroke.opacity * FADED : stroke.opacity;

  if (stroke.tool === "highlighter") {
    return (
      <path
        d={highlighterPath(stroke)}
        fill="none"
        stroke={stroke.color}
        strokeWidth={stroke.size}
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity={opacity}
        style={{ mixBlendMode: "multiply" }}
      />
    );
  }

  return <path d={penPath(stroke, true)} fill={stroke.color} opacity={opacity} />;
}

/** Transparent drawing surface over one chart page; a pen draws at once and fingers pass through unless `fingerDraws` is on. */
function InkLayer({
  strokes,
  settings,
  fingerDraws,
  isHidden,
  isEditing,
  activeSetlistId,
  onAddStroke,
  onEraseStroke,
  onPenSeen,
}: InkLayerProps) {
  const svgRef = useRef<SVGSVGElement>(null);
  const livePathRef = useRef<SVGPathElement>(null);
  const drawing = useRef<{ pointerId: number; isPen: boolean; points: InkPoint[]; hasPressure: boolean; frame: number } | null>(null);
  const latest = useRef({ strokes, settings, fingerDraws, isHidden, activeSetlistId, onAddStroke, onEraseStroke, onPenSeen });
  const [pageHeight, setPageHeight] = useState(PAGE_UNITS * 1.3);

  latest.current = { strokes, settings, fingerDraws, isHidden, activeSetlistId, onAddStroke, onEraseStroke, onPenSeen };

  useEffect(() => {
    const svg = svgRef.current;

    if (!svg || typeof ResizeObserver === "undefined") {
      return;
    }

    const observer = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;

      if (width > 0 && height > 0) {
        setPageHeight((PAGE_UNITS * height) / width);
      }
    });

    observer.observe(svg);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const svg = svgRef.current;

    if (!svg) {
      return;
    }

    // React registers touch listeners as passive, and only a non-passive one can stop Safari scrolling under the pen.
    const blockScroll = (eventArgs: TouchEvent) => {
      const { fingerDraws: canFingerDraw, isHidden: hidden } = latest.current;

      if (!hidden && (canFingerDraw || isStylusTouch(eventArgs))) {
        eventArgs.preventDefault();
      }
    };

    // The second finger of a pinch can land outside this page, so only the window sees every one.
    const dropFingerStroke = (eventArgs: TouchEvent) => {
      const active = drawing.current;

      if (active && !active.isPen && eventArgs.touches.length >= 2) {
        drawing.current = null;
        cancelAnimationFrame(active.frame);
        livePathRef.current?.setAttribute("d", "");
      }
    };

    svg.addEventListener("touchstart", blockScroll, { passive: false });
    svg.addEventListener("touchmove", blockScroll, { passive: false });
    window.addEventListener("touchstart", dropFingerStroke, { passive: true });

    return () => {
      window.removeEventListener("touchstart", dropFingerStroke);
      svg.removeEventListener("touchstart", blockScroll);
      svg.removeEventListener("touchmove", blockScroll);
    };
  }, []);

  const toPoint = (eventArgs: PointerEvent, rect: DOMRect): InkPoint => [
    ((eventArgs.clientX - rect.left) / rect.width) * PAGE_UNITS,
    ((eventArgs.clientY - rect.top) / rect.width) * PAGE_UNITS,
    eventArgs.pointerType === "pen" && eventArgs.pressure > 0 ? eventArgs.pressure : 0.5,
  ];

  const liveStroke = () => {
    const { settings: current } = latest.current;
    const isHighlighter = current.tool === "highlighter";

    return {
      tool: isHighlighter ? ("highlighter" as const) : ("pen" as const),
      color: current.color,
      size: isHighlighter ? HIGHLIGHTER_SIZE : current.penSize,
      opacity: isHighlighter ? HIGHLIGHTER_OPACITY : 1,
    };
  };

  const paintLive = () => {
    const active = drawing.current;
    const path = livePathRef.current;

    if (!active || !path) {
      return;
    }

    active.frame = 0;

    const shape = liveStroke();
    const isHighlighter = shape.tool === "highlighter";

    path.setAttribute(
      "d",
      isHighlighter
        ? highlighterPath(active)
        : penPath({ points: active.points, size: shape.size, hasPressure: active.hasPressure }, false)
    );
    path.setAttribute("fill", isHighlighter ? "none" : shape.color);
    path.setAttribute("stroke", isHighlighter ? shape.color : "none");
    path.setAttribute("stroke-width", String(shape.size));
    path.setAttribute("opacity", String(shape.opacity));
    path.style.mixBlendMode = isHighlighter ? "multiply" : "normal";
  };

  const eraseAt = ([pointX, pointY]: InkPoint) => {
    for (const stroke of latest.current.strokes) {
      if (stroke.setlistId !== latest.current.activeSetlistId) {
        continue;
      }

      const reach = ERASER_REACH + stroke.size / 2;
      const isHit = stroke.points.some(
        ([strokeX, strokeY]) => Math.hypot(strokeX - pointX, strokeY - pointY) <= reach
      );

      if (isHit) {
        latest.current.onEraseStroke(stroke.id);
      }
    }
  };

  const handlePointerDown = (eventArgs: React.PointerEvent<SVGSVGElement>) => {
    const isPen = eventArgs.pointerType === "pen";
    const interrupted = drawing.current;

    // With finger drawing on, a palm that lands just before the pen starts a stroke of its own. The pen takes over.
    if (isPen && interrupted && !interrupted.isPen) {
      drawing.current = null;
      cancelAnimationFrame(interrupted.frame);
      livePathRef.current?.setAttribute("d", "");
    }

    if (latest.current.isHidden || drawing.current || (!isPen && !latest.current.fingerDraws)) {
      return;
    }

    if (isPen) {
      latest.current.onPenSeen();
    }

    const rect = eventArgs.currentTarget.getBoundingClientRect();
    const point = toPoint(eventArgs.nativeEvent, rect);

    try {
      eventArgs.currentTarget.setPointerCapture(eventArgs.pointerId);
    } catch {
      // Capture is a nicety that keeps the stroke going past the page edge; drawing works without it.
    }
    drawing.current = {
      pointerId: eventArgs.pointerId,
      isPen,
      points: [point],
      hasPressure: isPen && eventArgs.pressure > 0,
      frame: 0,
    };

    if (latest.current.settings.tool === "eraser") {
      eraseAt(point);
    } else {
      paintLive();
    }
  };

  const handlePointerMove = (eventArgs: React.PointerEvent<SVGSVGElement>) => {
    const active = drawing.current;

    if (!active || active.pointerId !== eventArgs.pointerId) {
      return;
    }

    const rect = eventArgs.currentTarget.getBoundingClientRect();
    const native = eventArgs.nativeEvent;
    // The pen samples faster than the screen refreshes; the extra samples between frames only come through here.
    const samples = typeof native.getCoalescedEvents === "function" ? native.getCoalescedEvents() : [];
    const points = (samples.length > 0 ? samples : [native]).map((sample) => toPoint(sample, rect));

    if (latest.current.settings.tool === "eraser") {
      points.forEach(eraseAt);

      return;
    }

    active.points.push(...points);

    if (!active.frame) {
      active.frame = requestAnimationFrame(paintLive);
    }
  };

  const finishStroke = (eventArgs: React.PointerEvent<SVGSVGElement>, shouldKeep: boolean) => {
    const active = drawing.current;

    if (!active || active.pointerId !== eventArgs.pointerId) {
      return;
    }

    drawing.current = null;
    cancelAnimationFrame(active.frame);
    livePathRef.current?.setAttribute("d", "");

    if (shouldKeep && latest.current.settings.tool !== "eraser") {
      latest.current.onAddStroke({
        id: createInkId(),
        ...liveStroke(),
        hasPressure: active.hasPressure,
        points: active.points,
      });
    }
  };

  return (
    <svg
      ref={svgRef}
      data-ink-layer
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      className="absolute inset-0 h-full w-full select-none"
      style={{ WebkitTouchCallout: "none", cursor: fingerDraws && !isHidden ? "crosshair" : undefined }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={(eventArgs) => finishStroke(eventArgs, true)}
      onPointerCancel={(eventArgs) => finishStroke(eventArgs, false)}
    >
      {isHidden ? null : strokes.map((stroke) => (
            <StrokePath
              key={stroke.id}
              stroke={stroke}
              isFaded={isEditing && stroke.setlistId !== activeSetlistId}
            />
          ))}
      <path ref={livePathRef} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export { InkLayer, StrokePath };
