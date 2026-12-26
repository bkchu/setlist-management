import { isPDF } from "@/lib/utils";

type PageSize = { width: number; height: number };
type PageRenderer = { pageCount: number; renderPage: (page: number) => Promise<Blob> };

// Claude shrinks anything larger than this before looking, and then every box it returns is off.
const MAX_EDGE = 2576;
const MAX_TILES = 4784;
const TILE = 28;
const JPEG_QUALITY = 0.9;

/** Tells whether a page of this size reaches Claude unchanged. */
function fits({ width, height }: PageSize): boolean {
  const columns = Math.ceil(width / TILE);
  const rows = Math.ceil(height / TILE);

  return Math.max(columns, rows) * TILE <= MAX_EDGE && columns * rows <= MAX_TILES;
}

/** Shrinks a page, keeping its shape, to the largest size Claude looks at without resizing it. */
function fitPage(page: PageSize): PageSize {
  const scaleTo = (scale: number): PageSize => ({
    width: Math.max(1, Math.round(page.width * scale)),
    height: Math.max(1, Math.round(page.height * scale)),
  });
  let lowest = 0;
  let highest = 1;

  if (fits(page)) {
    return scaleTo(1);
  }

  for (let step = 0; step < 20; step += 1) {
    const middle = (lowest + highest) / 2;

    if (fits(scaleTo(middle))) {
      lowest = middle;
    } else {
      highest = middle;
    }
  }

  return scaleTo(lowest);
}

/** Makes a white canvas of the given size, because a see-through PNG would otherwise turn black as a JPEG. */
function createPageCanvas({ width, height }: PageSize) {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  const drawing = canvas.getContext("2d");

  if (!drawing) {
    throw new Error("This browser can't draw the chart");
  }

  drawing.fillStyle = "#ffffff";
  drawing.fillRect(0, 0, width, height);

  return { canvas, drawing };
}

/** Turns a drawn page into a JPEG. */
function toJpeg(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error("The chart could not be drawn"))),
      "image/jpeg",
      JPEG_QUALITY,
    );
  });
}

/** Draws an image chart as its one page, turned the way the browser shows it. */
async function openImage(file: Blob): Promise<PageRenderer> {
  const url = URL.createObjectURL(file);
  const image = new Image();

  try {
    image.src = url;
    await image.decode();
  } finally {
    URL.revokeObjectURL(url);
  }

  return {
    pageCount: 1,
    renderPage: async () => {
      const size = fitPage({ width: image.naturalWidth, height: image.naturalHeight });
      const { canvas, drawing } = createPageCanvas(size);

      drawing.drawImage(image, 0, 0, size.width, size.height);

      return toJpeg(canvas);
    },
  };
}

/** Draws the pages of a PDF chart one at a time, each at the largest size Claude looks at. */
async function openPdf(file: Blob): Promise<PageRenderer> {
  const [{ pdfjs }] = await Promise.all([import("react-pdf"), import("@/lib/pdf-worker")]);
  const pdf = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;

  return {
    pageCount: pdf.numPages,
    renderPage: async (pageNumber) => {
      const page = await pdf.getPage(pageNumber);
      const natural = page.getViewport({ scale: 1 });
      const enlarged = MAX_EDGE / Math.max(natural.width, natural.height);
      const size = fitPage({
        width: natural.width * enlarged,
        height: natural.height * enlarged,
      });
      const { canvas, drawing } = createPageCanvas(size);

      await page.render({
        canvasContext: drawing,
        viewport: page.getViewport({ scale: size.width / natural.width }),
      }).promise;

      return toJpeg(canvas);
    },
  };
}

/** Opens a chart file so its pages can be drawn as images. */
function openChart(name: string, file: Blob): Promise<PageRenderer> {
  return isPDF(name) ? openPdf(file) : openImage(file);
}

export { fitPage, openChart };
export type { PageRenderer, PageSize };
