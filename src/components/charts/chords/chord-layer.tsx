import { useMemo } from "react";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { usePageHeight } from "@/components/charts/use-page-height";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartChord } from "@/types/chart-reading";
import { layOutChords } from "./chord-layout";

interface ChordLayerProps {
  chords: ChartChord[];
  /** Leave out to show the chart in the key it is written in. */
  shift?: KeyShift;
}

/** Covers a chart page's chords and draws them in another key; its parent must be positioned and sized to the page. */
function ChordLayer({ chords, shift }: ChordLayerProps) {
  const { svgRef, pageHeight } = usePageHeight();
  const from = shift?.from;
  const to = shift?.to;
  const drawn = useMemo(
    () => layOutChords(chords, from && to ? { from, to } : undefined),
    [chords, from, to],
  );

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={to ? `Chords in ${to}` : "Corrected chords"}
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full select-none"
    >
      {/* Every cover sits under every name, so the patch for one chord never hides the chord beside it. */}
      {drawn.flatMap(({ id, covers }) =>
        covers.map((cover, index) => (
          <rect
            key={`${id}-${index}`}
            x={cover.left}
            y={cover.top}
            width={cover.width}
            height={cover.height}
            fill={cover.color}
          />
        )),
      )}
      {drawn.map(({ id, text, left, baseline, fontSize, color }) => (
        <text
          key={id}
          x={left}
          y={baseline}
          fontSize={fontSize}
          fontWeight={700}
          fontFamily="Helvetica, Arial, sans-serif"
          fill={color}
        >
          {text}
        </text>
      ))}
    </svg>
  );
}

export { ChordLayer };
