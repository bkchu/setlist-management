import { useEffect, useRef } from "react";
import type { MouseEvent } from "react";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { usePageHeight } from "@/components/charts/use-page-height";
import type { ChartBox, ChartChord } from "@/types/chart-reading";
import { layOutChords, measureName } from "./chord-layout";

interface ChordPickerProps {
  chords: ChartChord[];
  /** The chords being asked about. The rest then step back, without the names that would cover the lyrics. */
  focusedIds?: ReadonlySet<string>;
  onSelect: (chordId: string | undefined) => void;
  /** Set while a missed chord is being placed; gets the box under the tap. */
  onPlace?: (box: ChartBox) => void;
  /** Where a missed chord goes once it has a name. */
  placedBox?: ChartBox;
}

// About a fingertip at iPad width; chords are far smaller than that.
const TAP_REACH = 45;
const DEFAULT_CHORD_HEIGHT = 20;
const OUTLINE_GAP = 4;
const NAME_SIZE = 15;
const NAME_GAP = 3;

/** Returns how far a point is from a box, or 0 inside it. */
function getDistance([left, top, right, bottom]: ChartBox, x: number, y: number): number {
  return Math.hypot(Math.max(left - x, 0, x - right), Math.max(top - y, 0, y - bottom));
}

/** Tells whether two boxes share any space. */
function isOverlapping(first: ChartBox, second: ChartBox): boolean {
  return (
    first[0] < second[2] && first[2] > second[0] && first[1] < second[3] && first[3] > second[1]
  );
}

/** Finds the box around a chord and the ink beside it that says the same. */
function getOuterBox({ box, erase }: ChartChord): ChartBox {
  return erase.reduce<ChartBox>(
    (outer, ink) => [
      Math.min(outer[0], ink[0]),
      Math.min(outer[1], ink[1]),
      Math.max(outer[2], ink[2]),
      Math.max(outer[3], ink[3]),
    ],
    box,
  );
}

/** Finds a free spot for a chord's name on its own line, where it covers no lyric; under the chord when both sides are taken. */
function placeName({ chord, box }: ChartChord, taken: ChartBox[]): ChartBox {
  const [left, top, right, bottom] = box;
  const width = measureName(chord) * NAME_SIZE;
  const reach = OUTLINE_GAP + NAME_GAP;
  const spot = [right + reach, left - reach - width].find(
    (x) =>
      x >= 0 &&
      x + width <= PAGE_UNITS &&
      !taken.some((other) => isOverlapping([x, top, x + width, bottom], other)),
  );

  const nameLeft = spot ?? left - OUTLINE_GAP;
  const nameBottom =
    spot === undefined ? bottom + OUTLINE_GAP + NAME_SIZE : (top + bottom) / 2 + NAME_SIZE * 0.36;

  return [nameLeft, nameBottom - NAME_SIZE * 0.72, nameLeft + width, nameBottom];
}

/** Finds a spot for each name that needs one, clear of every chord and of the names placed before it. */
function placeNames(named: ChartChord[], chords: ChartChord[]): Map<string, ChartBox> {
  const taken = chords.flatMap(({ box, erase }) => [box, ...erase]);
  const spots = new Map<string, ChartBox>();

  named.forEach((chord) => {
    const spot = placeName(chord, taken);

    taken.push(spot);
    spots.set(chord.id, spot);
  });

  return spots;
}

/** Outlines the chords found on a page, or only the ones being asked about, names the ones nobody is sure of, and picks the one nearest to a tap. */
function ChordPicker({ chords, focusedIds, onSelect, onPlace, placedBox }: ChordPickerProps) {
  const { svgRef, pageHeight } = usePageHeight();
  const firstFocusedRef = useRef<SVGGElement>(null);
  const nameSpots = placeNames(focusedIds ? [] : chords.filter(({ isSure }) => !isSure), chords);
  // A corrected name can be wider than the one it replaced on the page.
  const nameEnds = new Map(
    layOutChords(
      chords.filter(({ isSure }) => isSure),
      undefined,
    ).map(({ id, text, left, fontSize }) => [id, left + measureName(text) * fontSize]),
  );
  const firstFocusedId = chords.find(({ id }) => focusedIds?.has(id))?.id;

  useEffect(() => {
    firstFocusedRef.current?.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [firstFocusedId]);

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
      aria-label="Chords on this chart"
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      onClick={handleClick}
      className={`absolute inset-0 h-full w-full ${onPlace ? "cursor-crosshair" : "cursor-pointer"}`}
    >
      {chords.map((found) => {
        const { id, chord, isSure } = found;
        const [left, top, printedRight, bottom] = isSure ? getOuterBox(found) : found.box;
        const right = Math.max(printedRight, nameEnds.get(id) ?? 0);
        const nameSpot = nameSpots.get(id);
        const isFocused = Boolean(focusedIds?.has(id));
        const isBackground = Boolean(focusedIds) && !isFocused;
        const isDoubted = isFocused || !isSure;
        const color = isDoubted ? "#c2410c" : "#78716c";

        return (
          <g
            key={id}
            ref={id === firstFocusedId ? firstFocusedRef : undefined}
            role="button"
            tabIndex={0}
            aria-label={isSure ? chord : `${chord}, to check`}
            aria-pressed={isFocused}
            className={isBackground ? "opacity-0 focus-visible:opacity-100" : undefined}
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
              fillOpacity={isDoubted ? 0.2 : 0}
              stroke={color}
              strokeOpacity={isDoubted ? 1 : 0.55}
              strokeWidth={isDoubted ? 2.5 : 1}
            />
            {nameSpot ? (
              <text
                x={nameSpot[0]}
                y={nameSpot[3]}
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
            ) : null}
          </g>
        );
      })}
      {placedBox ? (
        <rect
          data-testid="placed-chord"
          x={placedBox[0] - OUTLINE_GAP}
          y={placedBox[1] - OUTLINE_GAP}
          width={placedBox[2] - placedBox[0] + 2 * OUTLINE_GAP}
          height={placedBox[3] - placedBox[1] + 2 * OUTLINE_GAP}
          rx={3}
          fill="#c2410c"
          fillOpacity={0.2}
          stroke="#c2410c"
          strokeWidth={2.5}
          strokeDasharray="5 3"
        />
      ) : null}
    </svg>
  );
}

export { ChordPicker };
