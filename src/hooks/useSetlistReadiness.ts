import { useMemo } from 'react';
import { useAuth } from '@/hooks/use-auth';
import { useGetSetlistsByOrganization } from '@/api/setlists/list';
import {
  applyAllNewSuppression,
  buildAppearanceIndex,
  computeRowMemo,
  computeRowReadiness,
} from '@/lib/setlist-readiness';
import { formatSetlistCountdown } from '@/lib/dates';
import type { Setlist } from '@/types/setlist';
import type { ReadinessResult, RowMemo, RowState } from '@/types/setlist-readiness';

export function useSetlistReadiness(setlist: Setlist): ReadinessResult {
  const { user } = useAuth();
  const organizationId = user?.organizationId;
  const { data: historicalSetlists } = useGetSetlistsByOrganization(organizationId);

  const setlistDate = useMemo(() => new Date(setlist.date), [setlist.date]);

  const appearanceIndex = useMemo(() => {
    if (!historicalSetlists) {
      return new Map<string, never>();
    }

    return buildAppearanceIndex(historicalSetlists, setlist.id, setlistDate);
  }, [historicalSetlists, setlist.id, setlistDate]);

  const result = useMemo<ReadinessResult>(() => {
    const now = new Date();
    const songs = setlist.songs ?? [];

    const rawMemos: RowMemo[] = songs.map((setlistSong) => {
      const appearances = appearanceIndex.get(setlistSong.songId) ?? [];
      return computeRowMemo(setlistSong, appearances, now);
    });

    const historicalCount = historicalSetlists?.length ?? 0;
    const finalMemos = applyAllNewSuppression(rawMemos, historicalCount);

    const rows = new Map<string, RowState>();
    let needsAttention = 0;

    songs.forEach((setlistSong, index) => {
      const readiness = computeRowReadiness(setlistSong);

      if (readiness.kind !== 'ready') {
        needsAttention += 1;
      }

      // Blocker rows carry no memory line per spec
      const memo: RowMemo =
        readiness.kind === 'ready'
          ? finalMemos[index]
          : { kind: 'none' };

      rows.set(setlistSong.id, { readiness, memo });
    });

    return {
      rowsBySetlistSongId: rows,
      summary: {
        songCount: songs.length,
        needsAttention,
        countdown: formatSetlistCountdown(setlistDate, now),
      },
    };
  }, [setlist.songs, appearanceIndex, historicalSetlists, setlistDate]);

  return result;
}
