import type { MusicalKey } from '@/types/song';

export type RowReadiness =
  | { kind: 'ready'; key: MusicalKey }
  | { kind: 'no-key' }
  | { kind: 'no-chart'; key: MusicalKey }
  /** A chart was just added and its chords are being read. */
  | { kind: 'reading'; key: MusicalKey }
  /** There is a chart, but it is in another key and can't be moved. */
  | { kind: 'wrong-key'; key: MusicalKey };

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
  countdown: CountdownLabel | null;
}

export interface SetlistAppearance {
  setlistId: string;
  date: Date;
  key: MusicalKey | null;
}

export interface ReadinessResult {
  rowsBySetlistSongId: ReadonlyMap<string, RowState>;
  summary: SetlistSummary;
}
