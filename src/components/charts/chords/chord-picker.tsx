import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { usePageHeight } from "@/components/charts/use-page-height";
import type { ChartBox, ChartChord } from "@/types/chart-reading";

interface ChordPickerProps {
  chords: ChartChord[];
  selectedId?: string;
  onSelect: (chordId: string | undefined) => void;
  /** Set while a missed chord is being placed; gets the box under the tap. */
  onPlace?: (box: ChartBox) => void;
}

// About a fingertip at iPad width; chords are far smaller than that.
const TAP_REACH = 45;
const DEFAULT_CHORD_HEIGHT = 20;
const OUTLINE_GAP = 4;
const NAME_SIZE = 15;

/** Returns how far a point is from a box, or 0 inside it. */
function getDistance([left, top, right, bottom]: ChartBox, x: number, y: number): number {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/** Outlines every chord found on a page with the name it was read as, and picks the one nearest to a tap. */
function ChordPicker({ chords, selectedId, onSelect, onPlace }: ChordPickerProps) {
  const { svgRef, pageHeight } = usePageHeight();
  const selectedRef = useRef<SVGGElement>(null);

  useEffect(() => {
    selectedRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [selectedId]);

  const handleClick = (eventArgs: MouseEvent<SVGSVGElement>) => {
    const rect = eventArgs.currentTarget.getBoundingClientRect();
    const x = ((eventArgs.clientX - rect.left) / rect.width) * PAGE_UNITS;
    const y = ((eventArgs.clientY - rect.top) / rect.width) * PAGE_UNITS;

    if (onPlace) {
      const height = chords[0] ? chords[0].box[3] - chords[0].box[1] : DEFAULT_CHORD_HEIGHT;

      onPlace([x - height / 2, y - height / 2, x + height / 2, y + height / 2]);
      return;
    }

    const [nearest] = chords
      .map((chord) => ({ id: chord.id, distance: getDistance(chord.box, x, y) }))
      .sort((first, second) => first.distance - second.distance);

    onSelect(nearest && nearest.distance <= TAP_REACH ? nearest.id : undefined);
  };

  return (
    <svg
      ref={svgRef}
      role="group"
      aria-label="Chords on this page"
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      onClick={handleClick}
      className={`absolute inset-0 h-full w-full ${onPlace ? "cursor-crosshair" : "cursor-pointer"}`}
    >
      {chords.map(({ id, chord, box: [left, top, right, bottom], isSure }) => {
        const isSelected = id === selectedId;
        const color = isSelected ? "#1d4ed8" : isSure ? "#15803d" : "#c2410c";

        return (
          <g
            key={id}
            ref={isSelected ? selectedRef : undefined}
            role="button"
            tabIndex={0}
            aria-label={isSure ? chord : `${chord}, to check`}
            aria-pressed={isSelected}
            onKeyDown={(eventArgs) => {
              if (eventArgs.key === "Enter" || eventArgs.key === " ") {
                eventArgs.preventDefault();
                onSelect(id);
              }
            }}
          >
            <rect
              x={left - OUTLINE_GAP}
              y={top - OUTLINE_GAP}
              width={right - left + 2 * OUTLINE_GAP}
              height={bottom - top + 2 * OUTLINE_GAP}
              rx={3}
              fill={color}
              fillOpacity={isSelected ? 0.25 : isSure ? 0.06 : 0.2}
              stroke={color}
              strokeWidth={isSelected || !isSure ? 2.5 : 1.2}
            />
            <text
              x={left - OUTLINE_GAP}
              y={bottom + OUTLINE_GAP + NAME_SIZE}
              fontSize={NAME_SIZE}
              fontWeight={700}
              fontFamily="Helvetica, Arial, sans-serif"
              fill={color}
              stroke="#ffffff"
              strokeWidth={3}
              paintOrder="stroke"
            >
              {chord}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

export { ChordPicker };
