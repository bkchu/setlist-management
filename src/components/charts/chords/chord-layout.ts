import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { transposeChord } from "@/lib/chords/chord";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartBox, ChartChord } from "@/types/chart-reading";

type Cover = {
  left: number;
  top: number;
  width: number;
  height: number;
  color: string;
  /** How round the corners are, for paper that differs from what is around it. */
  radius: number;
  /** Clears an old patch down to the page, so it goes under every new one. */
  isPage?: boolean;
};
type DrawnChord = {
  id: string;
  text: string;
  left: number;
  baseline: number;
  fontSize: number;
  color: string;
  weight: number;
  /** Nobody is sure this is the right chord. */
  isUnsure: boolean;
  covers: Cover[];
};

const UNSURE_MARK = "?";
// The same orange, dark enough for light paper or light enough for dark paper.
const UNSURE_ON_LIGHT = "#b93a00";
const UNSURE_ON_DARK = "#ffa24d";
// How tall a capital letter is compared with the font size.
const CAPITAL_HEIGHT = 0.72;
// How wide bold Helvetica draws a character at font size 1, for the ones chord names are made of.
const CHARACTER_WIDTH = 0.6;
const CHARACTER_WIDTHS: Record<string, number> = {
  A: 0.72,
  B: 0.72,
  C: 0.72,
  D: 0.72,
  E: 0.67,
  F: 0.61,
  G: 0.78,
  m: 0.89,
  i: 0.28,
  j: 0.28,
  "/": 0.28,
  "(": 0.33,
  ")": 0.33,
};
const COVER_PADDING = 0.14;
// Small enough that a corner of the old chord can't show.
const COVER_ROUNDING = 0.2;
const PATCH_INSET = 0.06;
// A JPEG blurs the edge of a patch into the page.
const PATCH_FRINGE = 1;
// Boxes around handwriting already follow the ink; they only overlap this much so no line shows between two of them.
const SEAM = 0.3;
// One long name may make every name on the page this much smaller; past that only its own line shrinks.
const LARGEST_PAGE_SHRINK = 0.85;
const LARGEST_SHRINK = 0.6;
// The least space before the next chord, compared with the font size, so two names never read as one.
const CLEAR_SPACE = 0.35;
// Boxes this close to the page's usual height only differ by how they were measured.
const USUAL_HEIGHT = 0.25;

/** Estimates how wide a chord name is at font size 1. */
function measureName(text: string): number {
  return [...text].reduce(
    (width, character) => width + (CHARACTER_WIDTHS[character] ?? CHARACTER_WIDTH),
    0,
  );
}

/** Tells whether paper is dark enough that light ink reads better on it. */
function isDark(paper: string): boolean {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(paper.slice(start, start + 2), 16));

  return 0.3 * red + 0.59 * green + 0.11 * blue < 128;
}

/** Returns the middle value of a list of numbers. */
function findMedian(values: number[]): number {
  return [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)] ?? 0;
}

/** Makes the patch of paper that hides a box and some space around it. */
function createCover(
  [left, top, right, bottom]: ChartBox,
  color: string,
  padding: number,
  radius = 0,
): Cover {
  return {
    left: left - padding,
    top: top - padding,
    width: right - left + 2 * padding,
    height: bottom - top + 2 * padding,
    color,
    radius,
  };
}

/** Tells whether a chord differs from what the page itself says, so it is drawn in the page's own key too. */
function isCorrected({ chord, printed, isEdited }: ChartChord): boolean {
  return printed ? chord !== printed : Boolean(isEdited);
}

/** Tells whether two chords stand on one line of the page. */
function isBeside({ box }: ChartChord, other: ChartChord): boolean {
  return box[1] < other.box[3] && box[3] > other.box[1];
}

/** Finds how much room a chord has before the next chord on its line, or before the edge of the page. */
function findRoom(chord: ChartChord, chords: ChartChord[]): number {
  const [left] = chord.box;
  const nextLeft = chords
    .filter((other) => other.box[0] > left && isBeside(chord, other))
    .reduce((nearest, { box }) => Math.min(nearest, box[0]), PAGE_UNITS);

  return nextLeft - left;
}

/** Returns the font size a chord has on the page: the usual one, unless its box is clearly larger or smaller. */
function findNaturalSize({ box }: ChartChord, typicalHeight: number): number {
  const ratio = (box[3] - box[1]) / typicalHeight;
  const isUsual = Math.abs(ratio - 1) <= USUAL_HEIGHT;

  return (typicalHeight * (isUsual ? 1 : Math.min(Math.max(ratio, 0.85), 1.2))) / CAPITAL_HEIGHT;
}

/** Hides a chord and makes room for the name that ends at `textRight`. A patch the page prints its chords on goes whole and comes back around the new name, because parts of two patches look like a stain. */
function coverName(
  { box, paper, patch }: ChartChord,
  textRight: number,
  typicalHeight: number,
): Cover[] {
  const [left, top, right, bottom] = box;
  // A tall handwritten chord sits close to the lyrics around it.
  const height = Math.min(bottom - top, typicalHeight);

  if (!patch) {
    return [
      createCover(
        [left, top, Math.max(right, textRight), bottom],
        paper,
        height * COVER_PADDING,
        height * COVER_ROUNDING,
      ),
    ];
  }

  const [patchLeft, patchTop, patchRight, patchBottom] = patch.box;

  return [
    { ...createCover(patch.box, patch.page, PATCH_FRINGE), isPage: true },
    createCover(
      [patchLeft, patchTop, textRight + patchRight - right, patchBottom],
      paper,
      // Inside the old one, whose blurred edge is part of what goes.
      -PATCH_INSET * height,
      height * COVER_ROUNDING,
    ),
  ];
}

/** Works out where to draw a page's chords, at the size the page's own chords have. Without a shift only the chords the page has wrong are drawn, because it already shows the rest. */
function layOutChords(chords: ChartChord[], shift: KeyShift | undefined): DrawnChord[] {
  const typicalHeight = findMedian(chords.map(({ box }) => box[3] - box[1]));
  const named = chords
    .filter((chord) => shift || isCorrected(chord))
    .map((chord) => {
      const name = shift ? transposeChord(chord.chord, shift) : chord.chord;
      const text = chord.isSure ? name : name + UNSURE_MARK;
      const natural = findNaturalSize(chord, typicalHeight);

      return {
        chord,
        text,
        natural,
        fit: Math.min(1, findRoom(chord, chords) / (natural * (measureName(text) + CLEAR_SPACE))),
      };
    });
  const pageScale = Math.max(LARGEST_PAGE_SHRINK, Math.min(1, ...named.map(({ fit }) => fit)));

  return named.map(({ chord, text, natural }) => {
    const [left, top, , bottom] = chord.box;
    // Names on one line in different sizes look like a mistake, so the line takes the size its tightest name needs.
    const lineScale = Math.min(
      ...named.filter((other) => isBeside(chord, other.chord)).map(({ fit }) => fit),
    );
    const fontSize = natural * Math.max(LARGEST_SHRINK, Math.min(pageScale, lineScale));

    return {
      id: chord.id,
      text,
      left,
      baseline: (top + bottom) / 2 + (fontSize * CAPITAL_HEIGHT) / 2,
      fontSize,
      color: chord.isSure ? chord.ink : isDark(chord.paper) ? UNSURE_ON_DARK : UNSURE_ON_LIGHT,
      weight: chord.isLight ? 400 : 700,
      isUnsure: !chord.isSure,
      covers: [
        ...coverName(chord, left + measureName(text) * fontSize, typicalHeight),
        ...chord.erase.map((box) => createCover(box, chord.patch?.page ?? chord.paper, SEAM)),
      ],
    };
  });
}

export { isCorrected, layOutChords, measureName };
export type { Cover, DrawnChord };
