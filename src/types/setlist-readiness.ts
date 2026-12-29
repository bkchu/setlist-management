import type { MusicalKey, SongFile } from '@/types/song';

export type RowReadiness =
  | { kind: 'ready'; key: MusicalKey }
  | { kind: 'no-key' }
  | { kind: 'no-chart'; key: MusicalKey }
  /** A chart was just added and its chords are being read. */
  | { kind: 'reading'; key: MusicalKey }
  /** There is a chart, but it is in another key and can't be moved; one that could not be read has no `chartKey`. */
  | { kind: 'wrong-key'; key: MusicalKey; chartKey?: string };

export type RowMemo =
  | { kind: 'none' }
  /** Where the song was last, which is only good to know. */
  | {
      kind: 'neutral';
      text: string;
      variant?: 'new-song';
      /** The same with the key it had then, when that is not the one it has now. */
      withKey?: string;
    };

export interface RowState {
  readiness: RowReadiness;
  memo: RowMemo;
  /** The app guessed at some of this chart's chords and nobody has checked them. */
  doubt?: { chart: SongFile; count: number };
}

export type CountdownLabel =
  | { kind: 'today' }
  | { kind: 'tomorrow' }
  | { kind: 'future'; days: number; dayName: string }
  | { kind: 'past'; days: number };

export interface SetlistSummary {
  songCount: number;
  needsAttention: number;
  /** Songs whose chart is on its way to the team's key. */
  changing: number;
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
