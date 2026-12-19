import { useEffect, useRef, useState } from "react";
import { StrokePath } from "./ink-layer";
import { PAGE_UNITS } from "./ink-types";
import type { InkStroke } from "./ink-types";

/** Shows saved markings over one chart page without taking any input; its parent must be positioned and sized to the page. */
function InkMarkings({ strokes }: { strokes: InkStroke[] }) {
  const svgRef = useRef<SVGSVGElement>(null);
  const [pageHeight, setPageHeight] = useState(PAGE_UNITS * 1.3);

  useEffect(() => {
    const svg = svgRef.current;

    if (!svg || typeof ResizeObserver === "undefined") {
      return undefined;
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
