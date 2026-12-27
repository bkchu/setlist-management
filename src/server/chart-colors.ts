import jpeg from "jpeg-js";

type Pixels = { width: number; height: number; data: Uint8Array };
type PixelBox = [left: number, top: number, right: number, bottom: number];
type Rgb = [red: number, green: number, blue: number];
/** The color a page prints a chord on, and the color of the page around it. */
type Patch = { box: PixelBox; paper: Rgb; page: Rgb };

const RING = 3;
const INK_SHARE = 0.12;
// A page that prints its chords on a patch of its own color has the patch end this close, compared with the chord's height.
const PATCH_REACH = 0.8;
// The least difference between a patch and the page; below it is what a photo or a JPEG does by itself.
const MIN_PATCH_CONTRAST = 20;
// More ink than this beside a chord is the edge of a letter.
const MAX_INKED_SHARE = 0.002;
// Fewer patches than this are highlights someone added, or chance.
const MIN_PATCHES = 3;
const MIN_PATCH_SHARE = 0.1;
const MIN_CONTRAST = 90;
const MIN_INK_CONTRAST = 45;
const MIN_PEN_TINT = 45;
const MIN_PEN_SHARE = 0.02;
// A piece of print this small beside a pen stroke is a dark spot of the pen.
const MAX_CRUMB_PIXELS = 40;
// Print whose strokes are thinner than this, compared with its height, is regular; bold starts right above.
const MAX_LIGHT_STROKE = 0.121;
// The soft edge of a stroke.
const PEN_FRINGE = 3;
// A JPEG smears a faint haze of the pen's color farther out, a block of 8 pixels at a time. Anything darker than haze is a letter.
const HAZE_REACH = 9;
const MAX_HAZE_CONTRAST = 60;
// A highlighter is lighter than any pen someone writes chords with.
const MAX_PEN_LIGHTNESS = 0.62;
// Print is at least this far from the paper's color, and has less tint than any pen.
const MIN_PRINT_CONTRAST = 150;
const MAX_PRINT_TINT = 24;
// A JPEG tints the print near a pen with the pen's color, but print stays this much stronger than a pen mark with that little tint would be.
const MIN_PRINT_EXCESS = 0.2;
// With more of another color than this right around the ink, nobody can tell which of the two is the pen.
const MAX_OTHER_COLOR_SHARE = 0.05;
// The edge of a pen stroke has single dark pixels too; a letter has this many close together.
const PRINT_REACH = 3;
const MIN_PRINT_PIXELS = 9;
// The soft edge around a letter, which is lighter than print and has next to no tint.
const PRINT_EDGE = 2;
const MAX_EDGE_TINT = 30;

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

/** Tells whether a color leans the same way as the pen's, so red print beside a blue pen is not taken for ink. */
function leansLike(color: Rgb, pen: Rgb, paper: Rgb): boolean {
  const getLean = ([red, green, blue]: Rgb) => [
    red - green - (paper[0] - paper[1]),
    green - blue - (paper[1] - paper[2]),
  ];
  const [colorLean, penLean] = [getLean(color), getLean(pen)];

  return colorLean[0] * penLean[0] + colorLean[1] * penLean[1] > 0;
}

/** Joins columns that touch into runs. */
function toRuns(columns: Set<number>): Array<[left: number, right: number]> {
  const runs: Array<[left: number, right: number]> = [];

  [...columns]
    .sort((first, second) => first - second)
    .forEach((column) => {
      const last = runs.at(-1);

      if (last && column === last[1]) {
        last[1] = column + 1;
      } else {
        runs.push([column, column + 1]);
      }
    });

  return runs;
}

/** Makes one box out of boxes that sit right under each other with the same sides, so a page has fewer to store and draw. */
function stackBoxes(boxes: PixelBox[]): PixelBox[] {
  const stacked = new Map<string, PixelBox>();

  boxes.forEach(([left, top, right, bottom]) => {
    const above = stacked.get(`${left}-${right}-${top}`);

    if (above) {
      stacked.delete(`${left}-${right}-${top}`);
    }

    stacked.set(`${left}-${right}-${bottom}`, [left, above ? above[1] : top, right, bottom]);
  });

  return [...stacked.values()];
}

/** Returns how light a color looks, from 0 to 1. */
function getLightness([red, green, blue]: Rgb): number {
  return (0.3 * red + 0.59 * green + 0.11 * blue) / 255;
}

/** Marks every place within reach of a marked one. */
function spread(marks: Uint8Array, width: number, reach: number): Uint8Array {
  const height = marks.length / width;
  const across = new Uint8Array(marks.length);
  const result = new Uint8Array(marks.length);

  marks.forEach((isMarked, place) => {
    if (isMarked) {
      const start = place - (place % width);

      across.fill(1, Math.max(start, place - reach), Math.min(start + width, place + reach + 1));
    }
  });

  across.forEach((isMarked, place) => {
    if (isMarked) {
      const row = Math.floor(place / width);

      for (
        let near = Math.max(0, row - reach);
        near <= Math.min(height - 1, row + reach);
        near += 1
      ) {
        result[near * width + (place % width)] = 1;
      }
    }
  });

  return result;
}

/** Lists the groups of marked places that touch each other. */
function listBlobs(marks: Uint8Array, width: number): number[][] {
  const left = Uint8Array.from(marks);
  const blobs: number[][] = [];

  left.forEach((_isMarked, start) => {
    // Read again, because an earlier blob may have taken this place.
    if (!left[start]) {
      return;
    }

    const blob = [start];

    left[start] = 0;

    for (let index = 0; index < blob.length; index += 1) {
      for (let row = -1; row <= 1; row += 1) {
        for (let column = -1; column <= 1; column += 1) {
          const across = (blob[index] % width) + column;
          const next = blob[index] + row * width + column;

          if (across >= 0 && across < width && left[next]) {
            left[next] = 0;
            blob.push(next);
          }
        }
      }
    }

    blobs.push(blob);
  });

  return blobs;
}

/** Takes out specks that touch the pen: where strokes cross, the ink is as dark as print, but a letter is larger. */
function dropCrumbs(print: Uint8Array, pen: Uint8Array, width: number): Uint8Array {
  const nearPen = spread(pen, width, 1);
  const kept = Uint8Array.from(print);

  listBlobs(print, width)
    .filter((blob) => blob.length <= MAX_CRUMB_PIXELS && blob.some((place) => nearPen[place]))
    .forEach((blob) => blob.forEach((place) => kept.set([0], place)));

  return kept;
}

/** Finds the places that belong to printed letters: strong for how little tint they have, with enough of the same around them, plus their soft edges. */
function findPrint(
  colors: Rgb[],
  width: number,
  paper: Rgb,
  pen: Rgb,
  isPenColor: (color: Rgb) => boolean,
): Uint8Array {
  // Print is darker than light paper, and lighter than dark paper.
  const direction = getLightness(paper) > 0.5 ? 1 : -1;
  const getStrength = (color: Rgb) => direction * (getLightness(paper) - getLightness(color));
  const strengthPerTint = Math.max(0, getStrength(pen)) / Math.max(1, getTint(pen, paper));
  const dark = Uint8Array.from(colors, (color) => {
    const tint = getTint(color, paper);
    const isPlain =
      (tint <= MAX_PRINT_TINT || !isPenColor(color)) &&
      getDistance(color, paper) >= MIN_PRINT_CONTRAST;

    return isPlain || getStrength(color) - tint * strengthPerTint >= MIN_PRINT_EXCESS ? 1 : 0;
  });
  const print = dark.map((isDark, place) => {
    if (!isDark) {
      return 0;
    }

    let count = 0;

    for (let row = -PRINT_REACH; row <= PRINT_REACH; row += 1) {
      for (let column = -PRINT_REACH; column <= PRINT_REACH; column += 1) {
        const isInside =
          (place % width) + column >= 0 && (place % width) + column < width;

        count += isInside ? (dark[place + row * width + column] ?? 0) : 0;
      }
    }

    return count >= MIN_PRINT_PIXELS ? 1 : 0;
  });

  return spread(print, width, PRINT_EDGE).map((isNear, place) =>
    print[place] || (isNear && getTint(colors[place], paper) < MAX_EDGE_TINT) ? 1 : 0,
  );
}

/**
 * Narrows a box around handwriting to the strokes of a colored pen, so covering them leaves the lyrics they touch readable.
 * Pencil and black pen look like print, and a highlighter hides which ink is which, so then the whole box comes back, with a margin where there is room for one.
 */
function traceHandwriting(pixels: Pixels, box: PixelBox): PixelBox[] {
  const margin = Math.round((box[3] - box[1]) * 0.14);
  const outer: PixelBox = [
    Math.max(0, Math.floor(box[0]) - margin),
    Math.max(0, Math.floor(box[1]) - margin),
    Math.min(pixels.width, Math.ceil(box[2]) + margin),
    Math.min(pixels.height, Math.ceil(box[3]) + margin),
  ];
  const around: PixelBox = [
    Math.max(0, outer[0] - HAZE_REACH),
    Math.max(0, outer[1] - HAZE_REACH),
    Math.min(pixels.width, outer[2] + HAZE_REACH),
    Math.min(pixels.height, outer[3] + HAZE_REACH),
  ];
  const width = around[2] - around[0];
  const height = around[3] - around[1];
  const colors = listColors(pixels, around);
  // A thick marker can fill more than half of its box, so the paper is looked for around it too.
  const paper = findMedian(colors);
  const tinted = Uint8Array.from(colors, (color, place) => {
    const column = around[0] + (place % width);
    const row = around[1] + Math.floor(place / width);
    const isInside =
      column >= outer[0] && column < outer[2] && row >= outer[1] && row < outer[3];

    return isInside && getTint(color, paper) >= MIN_PEN_TINT ? 1 : 0;
  });
  const penColors = colors.filter((_color, place) => tinted[place]);

  if (penColors.length < (outer[2] - outer[0]) * (outer[3] - outer[1]) * MIN_PEN_SHARE) {
    return [trimMargin(pixels, box, outer)];
  }

  const penColor = findMedian(penColors);

  if (getLightness(paper) > 0.5 && getLightness(penColor) > MAX_PEN_LIGHTNESS) {
    return [trimMargin(pixels, box, outer)];
  }

  // The given box is tight around the ink, so colored print mostly gets in through the margin.
  const inkColors = listColors(pixels, box).filter((color) => getTint(color, paper) >= MIN_PEN_TINT);
  const otherColors = inkColors.filter((color) => !leansLike(color, penColor, paper));
  const isMixed = otherColors.length > inkColors.length * MAX_OTHER_COLOR_SHARE;
  const isPenColor = (color: Rgb) => isMixed || leansLike(color, penColor, paper);
  const found = findPrint(colors, width, paper, penColor, isPenColor);
  const pen = tinted.map((isTinted, place) =>
    isTinted && !found[place] && isPenColor(colors[place]) ? 1 : 0,
  );
  const print = dropCrumbs(found, pen, width);
  const haze = spread(pen, width, HAZE_REACH);
  const covered = spread(pen, width, PEN_FRINGE).map((isNear, place) =>
    isNear || (haze[place] && getDistance(colors[place], paper) < MAX_HAZE_CONTRAST) ? 1 : 0,
  );
  const strokes: PixelBox[] = [];

  for (let row = 0; row < height; row += 1) {
    const touched = new Set<number>();

    for (let column = 0; column < width; column += 1) {
      if (covered[row * width + column] && !print[row * width + column]) {
        touched.add(around[0] + column);
      }
    }

    toRuns(touched).forEach(([start, end]) =>
      strokes.push([start, around[1] + row, end, around[1] + row + 1]),
    );
  }

  return stackBoxes(strokes);
}

/** Takes the margin around a box back where it reaches ink that is no part of what the box holds, such as the lyrics above. */
function trimMargin(pixels: Pixels, box: PixelBox, outer: PixelBox): PixelBox {
  const colors = listColors(pixels, outer);
  const width = outer[2] - outer[0];
  const paper = findMedian(colors);
  const ink = Uint8Array.from(colors, (color) =>
    getDistance(color, paper) >= MIN_INK_CONTRAST ? 1 : 0,
  );
  const trimmed: PixelBox = [...outer];

  listBlobs(ink, width).forEach((blob) => {
    const [left, top, right, bottom] = blob.reduce<PixelBox>(
      (edges, place) => {
        const column = outer[0] + (place % width);
        const row = outer[1] + Math.floor(place / width);

        return [
          Math.min(edges[0], column),
          Math.min(edges[1], row),
          Math.max(edges[2], column + 1),
          Math.max(edges[3], row + 1),
        ];
      },
      [Infinity, Infinity, 0, 0],
    );

    if (bottom <= box[1]) {
      trimmed[1] = Math.max(trimmed[1], bottom);
    } else if (top >= box[3]) {
      trimmed[3] = Math.min(trimmed[3], top);
    } else if (right <= box[0]) {
      trimmed[0] = Math.max(trimmed[0], right);
    } else if (left >= box[2]) {
      trimmed[2] = Math.min(trimmed[2], left);
    }
  });

  return trimmed;
}

/** Writes a color as hex. */
function toHex(color: Rgb): string {
  return `#${color.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

/** Finds the paper color around a box and the color that stands out from it inside; `hasInk` is false when the box is blank paper. */
function findInk(pixels: Pixels, box: PixelBox): { paper: Rgb; ink: Rgb; hasInk: boolean } {
  const [left, top, right, bottom] = box;
  const ring = listColors(
    pixels,
    [left - RING, top - RING, right + RING, bottom + RING],
    (column, row) => column >= left && column < right && row >= top && row < bottom,
  );
  const inside = listColors(pixels, box);

  if (ring.length === 0 || inside.length === 0) {
    return { paper: [255, 255, 255], ink: [0, 0, 0], hasInk: false };
  }

  const paper = findMedian(ring);
  const farthest = inside
    .sort((first, second) => getDistance(second, paper) - getDistance(first, paper))
    .slice(0, Math.max(1, Math.round(inside.length * INK_SHARE)));
  const ink = findMedian(farthest);

  return { paper, ink, hasInk: getDistance(ink, paper) >= MIN_INK_CONTRAST };
}

/** Tells whether nothing is written in a patch besides its chord; covering it would otherwise cut into a lyric. */
function isClear(pixels: Pixels, [left, top, right, bottom]: PixelBox, patch: Patch): boolean {
  const [patchLeft, patchTop, patchRight, patchBottom] = patch.box;
  // The cover reaches a little past the patch, to hide its blurred edge.
  const around = listColors(
    pixels,
    [patchLeft - RING, patchTop - RING, patchRight + RING, patchBottom + RING],
    (column, row) =>
      column >= left - RING && column < right + RING && row >= top - RING && row < bottom + RING,
  );
  // The blurred edge has every color between the two, and ink has none of those.
  const contrast = getDistance(patch.paper, patch.page);
  const inked = around.filter(
    (color) =>
      (getDistance(color, patch.paper) + getDistance(color, patch.page) - contrast) / 2 >=
      MIN_INK_CONTRAST,
  );

  return inked.length <= around.length * MAX_INKED_SHARE;
}

/** Finds the patch of color a chord is printed on, with the color of the page around it, or returns undefined when it stands on the page itself. */
function findPatch(pixels: Pixels, box: PixelBox): Patch | undefined {
  const [left, top, right, bottom] = [
    Math.floor(box[0]),
    Math.floor(box[1]),
    Math.ceil(box[2]),
    Math.ceil(box[3]),
  ];
  const { paper } = findInk(pixels, box);
  const reach = Math.round((bottom - top) * PATCH_REACH);
  const [far, farther] = [reach + 1, reach + 1 + RING];
  const page = findMedian(
    listColors(
      pixels,
      [left - farther, top - farther, right + farther, bottom + farther],
      (column, row) =>
        column >= left - far && column < right + far && row >= top - far && row < bottom + far,
    ),
  );

  if (getDistance(page, paper) < MIN_PATCH_CONTRAST) {
    return undefined;
  }

  // One line of pixels at a distance from each side of the box.
  const sides: Array<(distance: number) => PixelBox> = [
    (distance) => [left - distance - 1, top, left - distance, bottom],
    (distance) => [left, top - distance - 1, right, top - distance],
    (distance) => [right + distance, top, right + distance + 1, bottom],
    (distance) => [left, bottom + distance, right, bottom + distance + 1],
  ];
  const [toLeft, toTop, toRight, toBottom] = sides.map((getLine) => {
    for (let distance = 0; distance <= reach; distance += 1) {
      const line = listColors(pixels, getLine(distance));
      const middle = line.length > 0 ? findMedian(line) : page;

      if (getDistance(middle, page) < getDistance(middle, paper)) {
        // The edge itself is blurred, so the patch ends a little farther out.
        return distance + RING - 1;
      }
    }

    return undefined;
  });

  if (
    toLeft === undefined ||
    toTop === undefined ||
    toRight === undefined ||
    toBottom === undefined
  ) {
    return undefined;
  }

  const patch: Patch = {
    box: [left - toLeft, top - toTop, right + toRight, bottom + toBottom],
    paper,
    page,
  };

  return isClear(pixels, box, patch) ? patch : undefined;
}

/** Finds the patches a page prints its chords on. Letters beside a patch can hide where one ends, so those take the size the others have; one missed patch would look like a stain among the clean ones. */
function findPatches(pixels: Pixels, boxes: PixelBox[]): Array<Patch | undefined> {
  const patches = boxes.map((box) => findPatch(pixels, box));
  const found = patches.flatMap((patch, index) => (patch ? [{ patch, box: boxes[index] }] : []));

  if (found.length < Math.max(MIN_PATCHES, boxes.length * MIN_PATCH_SHARE)) {
    return boxes.map(() => undefined);
  }

  const getMargin = (side: 0 | 1 | 2 | 3) => {
    const margins = found
      .map(({ patch, box }) => Math.abs(patch.box[side] - box[side]))
      .sort((first, second) => first - second);

    return margins[Math.floor(margins.length / 2)];
  };
  const [toLeft, toTop, toRight, toBottom] = [getMargin(0), getMargin(1), getMargin(2), getMargin(3)];
  const page = findMedian(found.map(({ patch }) => patch.page));
  const usualPaper = findMedian(found.map(({ patch }) => patch.paper));

  return boxes.map((box, index) => {
    const { paper } = findInk(pixels, box);
    const patch = patches[index];

    if (patch) {
      return { ...patch, page };
    }

    if ( getDistance(paper, usualPaper) >= getDistance(paper, page)) {
      return undefined;
    }

    const usual: Patch = {
      box: [box[0] - toLeft, box[1] - toTop, box[2] + toRight, box[3] + toBottom],
      paper,
      page,
    };

    return isClear(pixels, box, usual) ? usual : undefined;
  });
}

/** Names the colors of a chord and the paper around it, so the new chord looks like it belongs on the page; `hasInk` is false when the box is blank paper. */
function sampleChordColors(
  pixels: Pixels,
  box: PixelBox,
): { paper: string; ink: string; hasInk: boolean } {
  const { paper, ink, hasInk } = findInk(pixels, box);
  const isPaperDark = paper[0] + paper[1] + paper[2] < 384;

  return {
    paper: toHex(paper),
    // A faint or missed chord would give text nobody can read on the paper color.
    ink: getDistance(ink, paper) < MIN_CONTRAST ? (isPaperDark ? "#ffffff" : "#000000") : toHex(ink),
    hasInk,
  };
}

/** Measures how thick the strokes in a box are compared with their height, or returns undefined when there is no ink. */
function measureStroke(pixels: Pixels, box: PixelBox): number | undefined {
  const [left, top, right, bottom] = box.map(Math.round);
  const width = right - left;
  const colors = listColors(pixels, [left, top, right, bottom]);
  const { paper, ink, hasInk } = findInk(pixels, box);

  if (!hasInk || colors.length !== width * (bottom - top)) {
    return undefined;
  }

  const contrast = getDistance(ink, paper);
  const strength = colors.map((color) => Math.min(1, getDistance(color, paper) / contrast));
  const rows = strength.flatMap((value, place) =>
    value > 0.5 ? [Math.floor(place / width)] : [],
  );
  const area = strength.reduce((sum, value) => sum + value, 0);
  const edge = strength.reduce((sum, value, place) => {
    const before = place % width === 0 ? 0 : strength[place - 1];
    const last = place % width === width - 1 ? value : 0;
    const under = strength[place + width] ?? 0;

    return (
      sum +
      Math.abs(value - before) +
      last +
      Math.abs(value - under) +
      (place < width ? value : 0)
    );
  }, 0);
  // A stroke has two edges, so its area over half its edge is its thickness.
  const thickness = (2 * area) / edge;

  return thickness / (rows[rows.length - 1] - rows[0] + 1);
}

/** Tells whether a page prints its chords in regular type; one look at all of them, because a single small one can mislead. */
function isLightPrint(pixels: Pixels, boxes: PixelBox[]): boolean {
  const strokes = boxes
    .flatMap((box) => measureStroke(pixels, box) ?? [])
    .sort((first, second) => first - second);

  return strokes.length > 0 && strokes[Math.floor(strokes.length / 2)] <= MAX_LIGHT_STROKE;
}

export { decodePage, findPatches, isLightPrint, sampleChordColors, toHex, traceHandwriting };
export type { Pixels };
