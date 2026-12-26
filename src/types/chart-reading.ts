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
  /** A person typed or placed this chord, so it is drawn even when the chart is shown in its own key. */
  isEdited?: boolean;
  /** The paper and ink colors around the chord, as hex. */
  paper: string;
  ink: string;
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
  /** How many chords a person should check. */
  unsureCount: number;
  /** The chart is filed under a key its chords do not match, so a person has to say which is right. */
  needsKeyCheck: boolean;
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
  | { type: "add"; page: number; chord: string; box: ChartBox };

export type {
  ChartBox,
  ChartChord,
  ChartChordEdit,
  ChartPageChords,
  ChartReading,
  ChartReadingStatus,
  ChartReadingSummary,
};
