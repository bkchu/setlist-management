import { useRef } from "react";
import type { ReactNode } from "react";
import { Document, Page } from "react-pdf";
import { isImage, isPDF } from "@/lib/utils";
import "@/lib/pdf-worker";

interface ChartPageProps {
  name: string;
  url: string;
  /** Drawn over the page; it is positioned and sized to the page. */
  children?: ReactNode;
  pageNumber?: number;
  /** How wide a PDF page is drawn, in pixels; an image keeps its own size up to the room it has. */
  pdfWidth: number;
  imageClassName?: string;
  onPageCount?: (pageCount: number) => void;
  /** Gets a picture of a PDF page once it is drawn, for showing parts of it up close. */
  onPicture?: (url: string) => void;
}

/** Shows one page of an image or PDF chart with something drawn over it, or nothing for other kinds of file. */
function ChartPage({
  name,
  url,
  children,
  pageNumber = 1,
  pdfWidth,
  imageClassName,
  onPageCount,
  onPicture,
}: ChartPageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  if (isImage(name)) {
    return (
      <div className="relative h-fit w-fit max-w-full">
        <img src={url} alt={name} draggable={false} className={imageClassName} />
        {children}
      </div>
    );
  }

  if (isPDF(name)) {
    return (
      <Document file={url} onLoadSuccess={({ numPages }) => onPageCount?.(numPages)}>
        <div className="relative h-fit w-fit max-w-full">
          <Page
            pageNumber={pageNumber}
            width={pdfWidth}
            canvasRef={canvasRef}
            onRenderSuccess={() => {
              if (onPicture && canvasRef.current) {
                onPicture(canvasRef.current.toDataURL("image/jpeg", 0.85));
              }
            }}
            renderTextLayer={false}
            renderAnnotationLayer={false}
          />
          {children}
        </div>
      </Document>
    );
  }

  return null;
}

export { ChartPage };
