/** Left, top, right and bottom in page units: the page is 1000 units wide, and heights use the same unit. */
type ChartBox = [left: number, top: number, right: number, bottom: number];

type ChartChord = {
  id: string;
  /** The chord in the key the chart is written in. */
  chord: string;
  box: ChartBox;
  /** Other ink for the same chord, such as handwriting beside a printed one, that is covered too. */
  erase: ChartBox[];
  isSure: boolean;
  /** What the page itself says, when that is another chord: one that was left in the old key while handwriting moved the rest. */
  printed?: string;
  /** A person typed or placed this chord, so it is drawn even when the chart is shown in its own key. */
  isEdited?: boolean;
  /** The paper and ink colors around the chord, as hex. */
  paper: string;
  ink: string;
  /** The page prints its chords in regular type; without this they are drawn bold. */
  isLight?: boolean;
  /** The whole patch of color the page prints the chord on, and the color of the page around that; `paper` is the patch's own. */
  patch?: { box: ChartBox; page: string };
};

type ChartPageChords = { page: number; chords: ChartChord[] };

/**
 * reading: Claude is looking at it. ready: every chord is known. review: a person has something to check.
 * sheet_music and no_chords: there is nothing to move to another key. failed: it can be tried again.
 */
type ChartReadingStatus =
  | "reading"
  | "ready"
  | "review"
  | "sheet_music"
  | "no_chords"
  | "failed";

type ChartReadingSummary = {
  status: ChartReadingStatus;
  /** The key the chords are in, minor keys included. */
  key?: string;
  /** The key the page itself gives away, which stays when a person decides on another. */
  readKey?: string;
  /** How many chords a person should check. */
  unsureCount: number;
  /** How many of those the page itself shows as another chord, so they are wrong in its own key too. */
  misprintCount: number;
};

type ChartReading = ChartReadingSummary & {
  songFileId: string;
  musicalKey?: string;
  pages: ChartPageChords[];
};

type ChartChordEdit =
  | { type: "confirm"; id: string }
  | { type: "rename"; id: string; chord: string }
  | { type: "remove"; id: string }
  | { type: "add"; page: number; chord: string; box: ChartBox }
  /** Puts a chord back the way it was before an answer that was taken back. `left` is what the answer made of it, missing when it was removed; whatever someone else did since then stays. */
  | {
      type: "restore";
      page: number;
      chord: ChartChord;
      left?: Pick<ChartChord, "chord" | "isSure">;
    };

export type {
  ChartBox,
  ChartChord,
  ChartChordEdit,
  ChartPageChords,
  ChartReading,
  ChartReadingStatus,
  ChartReadingSummary,
};
