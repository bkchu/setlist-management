import { useEffect, useRef, useState } from "react";
import { PAGE_UNITS } from "@/components/charts/ink/ink-types";

/** Measures a drawing laid over a chart page and returns the page's height in page units, where the page is 1000 wide. */
function usePageHeight() {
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

  return { svgRef, pageHeight };
}

export { usePageHeight };
