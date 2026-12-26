import { usePageHeight } from "@/components/charts/use-page-height";
import { StrokePath } from "./ink-layer";
import { PAGE_UNITS } from "./ink-types";
import type { InkStroke } from "./ink-types";

/** Shows saved markings over one chart page without taking any input; its parent must be positioned and sized to the page. */
function InkMarkings({ strokes }: { strokes: InkStroke[] }) {
  const { svgRef, pageHeight } = usePageHeight();

  return (
    <svg
      ref={svgRef}
      data-ink-markings
      aria-hidden="true"
      viewBox={`0 0 ${PAGE_UNITS} ${pageHeight}`}
      preserveAspectRatio="none"
      className="pointer-events-none absolute inset-0 h-full w-full"
    >
      {strokes.map((stroke) => (
        <StrokePath key={stroke.id} stroke={stroke} isFaded={false} />
      ))}
    </svg>
  );
}

export { InkMarkings };
