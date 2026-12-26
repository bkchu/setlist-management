import { format, startOfDay } from 'date-fns';
import { listCharts, pickCharts } from '@/lib/chords/chart-key';
import type { MusicalKey, SetlistSong } from '@/types/song';
import type { RowMemo, RowReadiness, SetlistAppearance } from '@/types/setlist-readiness';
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

  return listCharts(setlistSong.song).some((file) => file.reading?.status === 'reading')
    ? { kind: 'reading', key }
    : { kind: 'wrong-key', key };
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
    return { kind: 'headsup', variant: 'new-song', text: 'New for the team' };
  }

  const lastAppearance = appearances[0];
  const lastKey = lastAppearance.key;
  const currentKey = setlistSong.key;
  const dateLabel = formatMemoDate(lastAppearance.date, now);

  if (currentKey && lastKey && currentKey !== lastKey) {
    return {
      kind: 'headsup',
      variant: 'key-changed',
      text: `${dateLabel} · ${lastKey} → ${currentKey}`,
    };
  }

  if (!lastKey || lastKey === currentKey) {
    return { kind: 'neutral', text: `Last played ${dateLabel}` };
  }

  return { kind: 'neutral', text: `Last played ${dateLabel} · ${lastKey}` };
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
    (memo) => memo.kind === 'headsup' && memo.variant === 'new-song'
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
  isBlocked,
};
