import type { MusicalKey } from '@/types/song';

export type RowReadiness =
  /** `checkCount` is how many chords on the chart may be wrong in this key. */
  | { kind: 'ready'; key: MusicalKey; checkCount?: number }
  | { kind: 'no-key' }
  | { kind: 'no-chart'; key: MusicalKey }
  /** A chart was just added and its chords are being read. */
  | { kind: 'reading'; key: MusicalKey }
  /** There is a chart, but someone has to say which key is on the page. */
  | { kind: 'which-key'; key: MusicalKey }
  /** There is a chart, but it is in another key and can't be moved. */
  | { kind: 'wrong-key'; key: MusicalKey };

/** One chart with chords someone should check, and the song it belongs to. */
export type ChartToCheck = { songId: string; fileId: string };

export type HeadsupVariant = 'key-changed' | 'new-song';

export type RowMemo =
  | { kind: 'none' }
  | { kind: 'neutral'; text: string }
  | { kind: 'headsup'; variant: HeadsupVariant; text: string };

export interface RowState {
  readiness: RowReadiness;
  memo: RowMemo;
}

export type CountdownLabel =
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'future'; days: number; dayName: string }
  | { kind: 'past'; days: number };

export interface SetlistSummary {
  songCount: number;
  needsAttention: number;
  /** Songs that can be played, with chords someone should check first. */
  toCheck: number;
  /** Songs whose chart is on its way to the team's key. */
  changing: number;
  countdown: CountdownLabel | null;
}

/** The one thing a setlist asks for next. */
export type SetlistNextStep = 'add-song' | 'open-charts' | 'check-chords' | 'fix-song';

export interface SetlistAppearance {
  setlistId: string;
  date: Date;
  key: MusicalKey | null;
}

export interface ReadinessResult {
  rowsBySetlistSongId: ReadonlyMap<string, RowState>;
  summary: SetlistSummary;
}
