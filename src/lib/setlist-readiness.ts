import type { MusicalKey, SetlistSong } from '@/types/song';
import type { RowReadiness, SetlistAppearance } from '@/types/setlist-readiness';
import type { Setlist } from '@/types/setlist';

export function computeRowReadiness(setlistSong: SetlistSong): RowReadiness {
  const key = setlistSong.key;

  if (!key) {
    return { kind: 'no-key' };
  }

  const keyedFiles = setlistSong.song.keyedFiles?.[key as MusicalKey];

  if (!keyedFiles || keyedFiles.length === 0) {
    return { kind: 'no-chart', key: key as MusicalKey };
  }

  return { kind: 'ready', key: key as MusicalKey };
}

export function buildAppearanceIndex(
  setlists: readonly Setlist[],
  currentSetlistId: string,
  currentSetlistDate: Date
): ReadonlyMap<string, SetlistAppearance[]> {
  const index = new Map<string, SetlistAppearance[]>();

  for (const setlist of setlists) {
    if (setlist.id === currentSetlistId) {
      continue;
    }

    const setlistDate = new Date(setlist.date);

    if (setlistDate >= currentSetlistDate) {
      continue;
    }

    for (const setlistSong of setlist.songs ?? []) {
      const existing = index.get(setlistSong.songId) ?? [];

      existing.push({
        setlistId: setlist.id,
        date: setlistDate,
        key: setlistSong.key ?? null,
      });

      index.set(setlistSong.songId, existing);
    }
  }

  for (const appearances of index.values()) {
    appearances.sort((left, right) => right.date.getTime() - left.date.getTime());
  }

  return index;
}

const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

export function formatMemoDate(date: Date, now: Date): string {
  const month = MONTH_NAMES[date.getUTCMonth()];
  const day = date.getUTCDate();
  const year = date.getUTCFullYear();
  const nowYear = now.getUTCFullYear();

  if (year === nowYear) {
    return `${month} ${day}`;
  }

  return `${month} ${day}, ${year}`;
}
