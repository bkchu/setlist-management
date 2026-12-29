import { format, startOfDay } from 'date-fns';
import { isReadingStatus, listCharts, pickCharts } from '@/lib/chords/chart-key';
import { getChartNotice, countDoubts } from '@/lib/chords/chart-notice';
import type { MusicalKey, SetlistSong } from '@/types/song';
import type {
  RowMemo,
  RowReadiness,
  RowState,
  SetlistAppearance,
} from '@/types/setlist-readiness';
import type { Setlist } from '@/types/setlist';

function computeRowReadiness(setlistSong: SetlistSong): RowReadiness {
  if (!setlistSong.key) {
    return { kind: 'no-key' };
  }

  const key = setlistSong.key as MusicalKey;
  const { files, isWrongKey } = pickCharts(setlistSong.song, key);

  if (files.length === 0) {
    return { kind: 'no-chart', key };
  }

  if (!isWrongKey) {
    return { kind: 'ready', key };
  }

  if (listCharts(setlistSong.song).some(isReadingStatus)) {
    return { kind: 'reading', key };
  }

  return {
    kind: 'wrong-key',
    key,
    chartKey: files.find(({ musicalKey }) => musicalKey)?.musicalKey,
  };
}

/** Finds the first chart of a song that shows guessed chords in the team's key. */
function findChordDoubt({ song, key }: SetlistSong): RowState['doubt'] {
  const { files, isWrongKey } = pickCharts(song, key);

  if (isWrongKey) {
    return undefined;
  }

  const [doubt] = files.flatMap((chart) => {
    const notice = getChartNotice({ chart, askedKey: key, isReading: false });

    const count = notice ? countDoubts(notice) : 0;

    return count > 0 ? [{ chart, count }] : [];
  });

  return doubt;
}

/** Tells whether a row needs someone to pick a key or fix its chart; a chart being read only needs a moment. */
function isBlocked(readiness: RowReadiness): boolean {
  return readiness.kind !== 'ready' && readiness.kind !== 'reading';
}

function countSongsNeedingAttention(setlistSongs: readonly SetlistSong[]): number {
  return setlistSongs.filter((setlistSong) => isBlocked(computeRowReadiness(setlistSong))).length;
}

function buildAppearanceIndex(
  setlists: readonly Setlist[],
  currentSetlistId: string,
  currentSetlistDate: Date
): ReadonlyMap<string, SetlistAppearance[]> {
  const index = new Map<string, SetlistAppearance[]>();
  const currentDayStart = startOfDay(currentSetlistDate);

  for (const setlist of setlists) {
    if (setlist.id === currentSetlistId) {
      continue;
    }

    const setlistDate = new Date(setlist.date);

    if (startOfDay(setlistDate) >= currentDayStart) {
      continue;
    }

    for (const setlistSong of setlist.songs ?? []) {
      const existing = index.get(setlistSong.songId) ?? [];

      existing.push({
        setlistId: setlist.id,
        date: setlistDate,
        key: (setlistSong.key as MusicalKey | undefined) ?? null,
      });

      index.set(setlistSong.songId, existing);
    }
  }

  for (const appearances of index.values()) {
    appearances.sort((left, right) => right.date.getTime() - left.date.getTime());
  }

  return index;
}

function formatMemoDate(date: Date, now: Date): string {
  if (date.getFullYear() === now.getFullYear()) {
    return format(date, 'MMM d');
  }

  return format(date, 'MMM d, yyyy');
}

function computeRowMemo(
  setlistSong: SetlistSong,
  appearances: readonly SetlistAppearance[],
  now: Date
): RowMemo {
  if (appearances.length === 0) {
    return { kind: 'neutral', variant: 'new-song', text: 'New for the team' };
  }

  const lastAppearance = appearances[0];
  const lastKey = lastAppearance.key;
  // The setlist before this one may still be ahead of everyone.
  const isAhead = lastAppearance.date > now;
  const when = `${isAhead ? 'Also on' : 'Last played'} ${formatMemoDate(lastAppearance.date, now)}`;

  return {
    kind: 'neutral',
    // A second key in the row reads as the one to play in, so it waits until someone picks a key.
    text: when,
    withKey:
      lastKey && lastKey !== setlistSong.key && !isAhead ? `${when}, in ${lastKey}.` : undefined,
  };
}

const HISTORICAL_THRESHOLD = 3;

function applyAllNewSuppression(
  memos: readonly RowMemo[],
  historicalSetlistCount: number
): readonly RowMemo[] {
  if (historicalSetlistCount >= HISTORICAL_THRESHOLD) {
    return memos;
  }

  if (memos.length === 0) {
    return memos;
  }

  const allAreNewSong = memos.every(
    (memo) => memo.kind === 'neutral' && memo.variant === 'new-song'
  );

  if (!allAreNewSong) {
    return memos;
  }

  return memos.map(() => ({ kind: 'none' as const }));
}

export {
  applyAllNewSuppression,
  buildAppearanceIndex,
  computeRowMemo,
  computeRowReadiness,
  countSongsNeedingAttention,
  formatMemoDate,
  findChordDoubt,
  isBlocked,
};
