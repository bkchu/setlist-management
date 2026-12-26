import jpeg from "jpeg-js";

type Pixels = { width: number; height: number; data: Uint8Array };
type PixelBox = [left: number, top: number, right: number, bottom: number];
type Rgb = [red: number, green: number, blue: number];

const RING = 3;
const INK_SHARE = 0.12;
const MIN_CONTRAST = 90;
const MIN_INK_CONTRAST = 45;
const MIN_PEN_TINT = 45;
const MIN_PEN_SHARE = 0.02;
const PEN_BAND = 4;
// A JPEG smears a pen's color this far past the stroke.
const PEN_FRINGE = 3;

/** Decodes a page image so its colors can be read, throwing when the bytes are not a JPEG. */
function decodePage(bytes: Uint8Array): Pixels {
  return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true });
}

/** Lists the colors inside a box, leaving out everything the skip test names and pixels off the page. */
function listColors(
  { width, height, data }: Pixels,
  [left, top, right, bottom]: PixelBox,
  isSkipped: (column: number, row: number) => boolean = () => false,
): Rgb[] {
  const colors: Rgb[] = [];

  for (let row = Math.max(0, Math.floor(top)); row < Math.min(height, Math.ceil(bottom)); row += 1) {
    for (
      let column = Math.max(0, Math.floor(left));
      column < Math.min(width, Math.ceil(right));
      column += 1
    ) {
      if (!isSkipped(column, row)) {
        const offset = (row * width + column) * 4;

        colors.push([data[offset], data[offset + 1], data[offset + 2]]);
      }
    }
  }

  return colors;
}

/** Returns the middle value of each color part, which a few stray dark pixels do not move. */
function findMedian(colors: Rgb[]): Rgb {
  const middle = Math.floor(colors.length / 2);
  const parts = [0, 1, 2].map(
    (part) => colors.map((color) => color[part]).sort((first, second) => first - second)[middle],
  );

  return parts as Rgb;
}

/** Returns how far apart two colors are, summed over red, green and blue. */
function getDistance(first: Rgb, second: Rgb): number {
  return first.reduce((sum, part, index) => sum + Math.abs(part - second[index]), 0);
}

/** Returns how far a color's tint is from the paper's; black print has nearly none, however dark it is. */
function getTint([red, green, blue]: Rgb, paper: Rgb): number {
  return (
    Math.abs(red - green - (paper[0] - paper[1])) + Math.abs(green - blue - (paper[1] - paper[2]))
  );
}

/** Joins the columns a pen touched into runs that take in the smear on both sides. */
function toRuns(columns: number[]): Array<[left: number, right: number]> {
  const runs: Array<[left: number, right: number]> = [];

  columns.forEach((column) => {
    const last = runs.at(-1);

    if (last && column - PEN_FRINGE <= last[1]) {
      last[1] = column + 1 + PEN_FRINGE;
    } else {
      runs.push([column - PEN_FRINGE, column + 1 + PEN_FRINGE]);
    }
  });

  return runs;
}

/**
 * Narrows a box around handwriting to the strokes of a colored pen, so covering them leaves the lyrics under them readable.
 * Pencil and black pen look like print, so their whole box comes back.
 */
function traceHandwriting(pixels: Pixels, box: PixelBox): PixelBox[] {
  const { width, height, data } = pixels;
  const paper = findMedian(listColors(pixels, box));
  const margin = Math.round((box[3] - box[1]) * 0.14);
  const left = Math.max(0, Math.floor(box[0]) - margin);
  const right = Math.min(width, Math.ceil(box[2]) + margin);
  const top = Math.max(0, Math.floor(box[1]) - margin);
  const bottom = Math.min(height, Math.ceil(box[3]) + margin);
  const penRows = new Map<number, number[]>();
  let penCount = 0;

  for (let row = top; row < bottom; row += 1) {
    for (let column = left; column < right; column += 1) {
      const offset = (row * width + column) * 4;

      if (getTint([data[offset], data[offset + 1], data[offset + 2]], paper) >= MIN_PEN_TINT) {
        const touched = penRows.get(row) ?? [];

        touched.push(column);
        penRows.set(row, touched);
        penCount += 1;
      }
    }
  }

  if (penCount < (right - left) * (bottom - top) * MIN_PEN_SHARE) {
    return [box];
  }

  const strokes: PixelBox[] = [];

  for (let row = top - PEN_FRINGE; row < bottom + PEN_FRINGE; row += PEN_BAND) {
    const touched = new Set<number>();

    for (let near = row - PEN_FRINGE; near < row + PEN_BAND + PEN_FRINGE; near += 1) {
      penRows.get(near)?.forEach((column) => touched.add(column));
    }

    toRuns([...touched].sort((first, second) => first - second)).forEach(([start, end]) =>
      strokes.push([start, row, end, row + PEN_BAND]),
    );
  }

  return strokes;
}

/** Writes a color as hex. */
function toHex(color: Rgb): string {
  return `#${color.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/** Finds the paper color around a chord and the color the chord is printed in, so the new chord looks like it belongs on the page; `hasInk` is false when the box is blank paper. */
function sampleChordColors(
  pixels: Pixels,
  box: PixelBox,
): { paper: string; ink: string; hasInk: boolean } {
  const [left, top, right, bottom] = box;
  const ring = listColors(
    pixels,
    [left - RING, top - RING, right + RING, bottom + RING],
    (column, row) => column >= left && column < right && row >= top && row < bottom,
  );
  const inside = listColors(pixels, box);

  if (ring.length === 0 || inside.length === 0) {
    return { paper: "#ffffff", ink: "#000000", hasInk: false };
  }

  const paper = findMedian(ring);
  const farthest = inside
    .sort((first, second) => getDistance(second, paper) - getDistance(first, paper))
    .slice(0, Math.max(1, Math.round(inside.length * INK_SHARE)));
  const ink = findMedian(farthest);
  const contrast = getDistance(ink, paper);
  const isPaperDark = paper[0] + paper[1] + paper[2] < 384;

  return {
    paper: toHex(paper),
    // A faint or missed chord would give text nobody can read on the paper color.
    ink: contrast < MIN_CONTRAST ? (isPaperDark ? "#ffffff" : "#000000") : toHex(ink),
    hasInk: contrast >= MIN_INK_CONTRAST,
  };
}

export { decodePage, sampleChordColors, traceHandwriting };
export type { Pixels };
