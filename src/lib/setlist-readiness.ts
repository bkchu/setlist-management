import { format, startOfDay } from 'date-fns';
import {
  isMovable,
  isReadingStatus,
  listCharts,
  needsKeyAnswer,
  pickCharts,
} from '@/lib/chords/chart-key';
import type { ChartPick } from '@/lib/chords/chart-key';
import type { MusicalKey, SetlistSong, SongFile } from '@/types/song';
import type {
  ChartToCheck,
  RowMemo,
  RowReadiness,
  SetlistAppearance,
  SetlistNextStep,
  SetlistSummary,
} from '@/types/setlist-readiness';
import type { Setlist } from '@/types/setlist';

/** Counts the chords on a chart that may be wrong the way it is shown; in its own key only the ones the page itself has wrong. */
function countChecks(file: SongFile, shift: ChartPick['shift']): number {
  const { reading } = file;

  // Nobody can answer for a chart that has sheet music on another page.
  return isMovable(file) ? ((shift ? reading?.unsureCount : reading?.misprintCount) ?? 0) : 0;
}

/** Lists the charts of a setlist's songs that have chords to check, in the order they are played. */
function listChartsToCheck(setlistSongs: readonly SetlistSong[]): ChartToCheck[] {
  return setlistSongs.flatMap((setlistSong) => {
    const readiness = computeRowReadiness(setlistSong);

    if (readiness.kind !== 'ready' || !readiness.checkCount) {
      return [];
    }

    const { files, shift } = pickCharts(setlistSong.song, setlistSong.key);

    return files
      .filter((file) => countChecks(file, shift) > 0)
      .map((file) => ({ songId: setlistSong.songId, fileId: file.id }));
  });
}

function computeRowReadiness(setlistSong: SetlistSong): RowReadiness {
  if (!setlistSong.key) {
    return { kind: 'no-key' };
  }

  const key = setlistSong.key as MusicalKey;
  const { files, shift, isWrongKey } = pickCharts(setlistSong.song, key);

  if (files.length === 0) {
    return { kind: 'no-chart', key };
  }

  // Even in the asked key a chart may be saved wrong, and then the whole page is in another one.
  if (files.some(needsKeyAnswer)) {
    return { kind: 'which-key', key };
  }

  if (!isWrongKey) {
    const checkCount = files.reduce((count, file) => count + countChecks(file, shift), 0);

    return checkCount > 0 ? { kind: 'ready', key, checkCount } : { kind: 'ready', key };
  }

  if (listCharts(setlistSong.song).some(isReadingStatus)) {
    return { kind: 'reading', key };
  }

  return files.some((file) => file.reading && !file.musicalKey)
    ? { kind: 'which-key', key }
    : { kind: 'wrong-key', key };
}

/** Tells whether a row needs someone to pick a key or fix its chart; a chart being read only needs a moment. */
function isBlocked(readiness: RowReadiness): boolean {
  return readiness.kind !== 'ready' && readiness.kind !== 'reading';
}

/** Picks the one button of a setlist page that stands out. */
function getNextStep({
  songCount,
  needsAttention,
  toCheck,
  countdown,
}: SetlistSummary): SetlistNextStep {
  if (songCount === 0) {
    return 'add-song';
  }

  // On the day itself people come to play, whatever is left to do.
  if (countdown?.kind === 'today') {
    return 'open-charts';
  }

  // A song nobody can play is worse than one with a few chords in doubt.
  if (needsAttention > 0) {
    return 'fix-song';
  }

  return toCheck > 0 ? 'check-chords' : 'open-charts';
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
  getNextStep,
  isBlocked,
  listChartsToCheck,
};
