import { useEffect, useMemo, useState } from 'react';
import { isSameDay, startOfDay } from 'date-fns';
import { useAuth } from '@/hooks/use-auth';
import { useGetSetlistsByOrganization } from '@/api/setlists/list';
import {
  applyAllNewSuppression,
  buildAppearanceIndex,
  computeRowMemo,
  computeRowReadiness,
  isBlocked,
  listChartsToCheck,
} from '@/lib/setlist-readiness';
import { formatSetlistCountdown } from '@/lib/dates';
import type { Setlist } from '@/types/setlist';
import type { ReadinessResult, RowMemo, RowState } from '@/types/setlist-readiness';

const DAY_CHECK_INTERVAL_MS = 60 * 1000;

function useToday(): Date {
  const [today, setToday] = useState(() => startOfDay(new Date()));

  useEffect(() => {
    // Polling instead of one timeout aimed at midnight: timers stall while a device sleeps.
    const intervalId = window.setInterval(() => {
      const currentDay = startOfDay(new Date());

      setToday((previousDay) =>
        isSameDay(previousDay, currentDay) ? previousDay : currentDay
      );
    }, DAY_CHECK_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, []);

  return today;
}

function useSetlistReadiness(setlist: Setlist): ReadinessResult {
  const today = useToday();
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
    const songs = setlist.songs ?? [];

    const rawMemos: RowMemo[] = songs.map((setlistSong) => {
      const appearances = appearanceIndex.get(setlistSong.songId) ?? [];
      return computeRowMemo(setlistSong, appearances, today);
    });

    const historicalCount = historicalSetlists?.length ?? 0;
    const finalMemos = applyAllNewSuppression(rawMemos, historicalCount);

    const rows = new Map<string, RowState>();
    let needsAttention = 0;
    let changing = 0;

    songs.forEach((setlistSong, index) => {
      const readiness = computeRowReadiness(setlistSong);

      if (isBlocked(readiness)) {
        needsAttention += 1;
      }

      if (readiness.kind === 'reading') {
        changing += 1;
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
        toCheck: listChartsToCheck(songs).length,
        changing,
        countdown: formatSetlistCountdown(setlistDate, today),
      },
    };
  }, [setlist.songs, appearanceIndex, historicalSetlists, setlistDate, today]);

  return result;
}

export { useSetlistReadiness };
