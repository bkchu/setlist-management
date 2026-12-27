import { useMemo } from "react";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { usePageHeight } from "@/components/charts/use-page-height";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartChord } from "@/types/chart-reading";
import { layOutChords } from "./chord-layout";
import type { Cover, DrawnChord } from "./chord-layout";

interface ChordLayerProps {
  chords: ChartChord[];
  /** Leave out to show the chart in the key it is written in. */
  shift?: KeyShift;
}

/** Draws the outline of a cover, clockwise like all of them, so covers that overlap never cut a hole in each other. */
function drawCover({ left, top, width, height, radius }: Cover): string {
  if (radius === 0) {
    return `M${left} ${top}h${width}v${height}h${-width}z`;
  }

  const curve = (across: number, down: number) =>
    `a${radius} ${radius} 0 0 1 ${across * radius} ${down * radius}`;
  const [straightAcross, straightDown] = [width - 2 * radius, height - 2 * radius];

  return [
    `M${left + radius} ${top}h${straightAcross}`,
    `${curve(1, 1)}v${straightDown}`,
    `${curve(-1, 1)}h${-straightAcross}`,
    `${curve(-1, -1)}v${-straightDown}`,
    `${curve(1, -1)}z`,
  ].join("");
}

/** Joins the covers of one paper color into one shape, the page's own color first so the patches lie on top. Side by side, two shapes that share an edge let a trace of the old ink through on a small screen. */
function joinCovers(drawn: DrawnChord[]): Array<{ color: string; path: string }> {
  const paths = new Map<string, string>();
  const covers = drawn.flatMap((chord) => chord.covers);

  [...covers.filter(({ isPage }) => isPage), ...covers.filter(({ isPage }) => !isPage)].forEach(
    (cover) => {
      paths.set(cover.color, (paths.get(cover.color) ?? "") + drawCover(cover));
    },
  );

  return [...paths].map(([color, path]) => ({ color, path }));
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
  const unsureCount = drawn.filter(({ isUnsure }) => isUnsure).length;

  return (
    <svg
      ref={svgRef}
      role="img"
      aria-label={[
        to ? `Chords in ${to}` : "Corrected chords",
        unsureCount > 0 ? `${unsureCount} may be wrong` : "",
      ]
        .filter(Boolean)
        .join(", ")}
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full select-none"
    >
      {/* Only the drawing starts over for a new key, to fade in. The svg has to stay, because it is what gets measured. */}
      <g key={to} className="chords-appear">
        {/* Every cover sits under every name, so the patch for one chord never hides the chord beside it. */}
        {joinCovers(drawn).map(({ color, path }) => (
          <path key={color} d={path} fill={color} />
        ))}
        {drawn.map(({ id, text, left, baseline, fontSize, color, weight }) => (
          <text
            key={id}
            x={left}
            y={baseline}
            fontSize={fontSize}
            fontWeight={weight}
            fontFamily="Helvetica, Arial, sans-serif"
            fill={color}
          >
            {text}
          </text>
        ))}
      </g>
    </svg>
  );
}

export { ChordLayer };
