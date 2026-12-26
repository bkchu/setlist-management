import { PAGE_UNITS } from "@/components/charts/ink/ink-types";
import { transposeChord } from "@/lib/chords/chord";
import type { KeyShift } from "@/lib/chords/chord";
import type { ChartBox, ChartChord } from "@/types/chart-reading";

type Cover = { left: number; top: number; width: number; height: number; color: string };
type DrawnChord = {
  id: string;
  text: string;
  left: number;
  baseline: number;
  fontSize: number;
  color: string;
  covers: Cover[];
};

// How tall a capital letter is compared with the font size.
const CAPITAL_HEIGHT = 0.72;
const CHARACTER_WIDTH = 0.62;
const NARROW_WIDTHS: Record<string, number> = { "/": 0.36, "(": 0.36, ")": 0.36, m: 0.9, i: 0.3 };
const COVER_PADDING = 0.14;
const LARGEST_SHRINK = 0.6;

/** Estimates how wide a chord name is at font size 1. */
function measure(text: string): number {
  return [...text].reduce(
    (width, character) => width + (NARROW_WIDTHS[character] ?? CHARACTER_WIDTH),
    0,
  );
}

/** Returns the middle value of a list of numbers. */
function findMedian(values: number[]): number {
  return [...values].sort((first, second) => first - second)[Math.floor(values.length / 2)] ?? 0;
}

/** Makes the patch of paper that hides a box, a little larger than the box so no edge of the old ink shows. */
function createCover([left, top, right, bottom]: ChartBox, color: string): Cover {
  const padding = (bottom - top) * COVER_PADDING;

  return {
    left: left - padding,
    top: top - padding,
    width: right - left + 2 * padding,
    height: bottom - top + 2 * padding,
    color,
  };
}

/** Finds how much room a chord has before the next chord on its line, or before the edge of the page. */
function findRoom(chord: ChartChord, chords: ChartChord[]): number {
  const [left, top, , bottom] = chord.box;
  const nextLeft = chords
    .filter(({ box }) => box[0] > left && box[1] < bottom && box[3] > top)
    .reduce((nearest, { box }) => Math.min(nearest, box[0]), PAGE_UNITS);

  return nextLeft - left;
}

/** Works out where to draw a page's chords, at the size the page's own chords have. Without a shift only the chords a person fixed are drawn, because the page already shows the rest. */
function layOutChords(chords: ChartChord[], shift: KeyShift | undefined): DrawnChord[] {
  const typicalHeight = findMedian(chords.map(({ box }) => box[3] - box[1]));

  return chords
    .filter((chord) => shift || chord.isEdited)
    .map((chord) => {
      const [left, top, , bottom] = chord.box;
      const text = shift ? transposeChord(chord.chord, shift) : chord.chord;
      const height = Math.min(Math.max(bottom - top, typicalHeight * 0.85), typicalHeight * 1.2);
      const natural = height / CAPITAL_HEIGHT;
      const width = measure(text) * natural;
      const room = findRoom(chord, chords) - natural * 0.25;
      const scale = width > room ? Math.max(LARGEST_SHRINK, room / width) : 1;
      const fontSize = natural * scale;
      const textCover: ChartBox = [left, top, left + measure(text) * fontSize, bottom];

      return {
        id: chord.id,
        text,
        left,
        baseline: (top + bottom) / 2 + (fontSize * CAPITAL_HEIGHT) / 2,
        fontSize,
        color: chord.ink,
        covers: [chord.box, ...chord.erase, textCover].map((box) => createCover(box, chord.paper)),
      };
    });
}

export { layOutChords };
export type { DrawnChord };
