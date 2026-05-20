import type { MusicalKey, SetlistSong } from '@/types/song';
import type { RowReadiness } from '@/types/setlist-readiness';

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
