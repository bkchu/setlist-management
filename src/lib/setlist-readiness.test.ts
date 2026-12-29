import { describe, it, expect } from 'vitest';
import { computeRowReadiness, listChartsToCheck } from './setlist-readiness';
import type { SetlistSong } from '@/types/song';
import type { ChartReadingSummary } from '@/types/chart-reading';

function makeSetlistSong(overrides: Partial<SetlistSong>): SetlistSong {
  return {
    id: 'sls-1',
    songId: 'song-1',
    order: 0,
    key: undefined,
    notes: '',
    sectionOrder: [],
    song: {
      id: 'song-1',
      title: 'Test Song',
      artist: '',
      files: [],
      keyedFiles: {},
      defaultSectionOrder: [],
    } as SetlistSong['song'],
    ...overrides,
  } as SetlistSong;
}

describe('listChartsToCheck', () => {
  const makeReadSong = (songId: string, unsureCounts: number[], reading = {}) =>
    makeSetlistSong({
      songId,
      key: 'E',
      song: {
        ...makeSetlistSong({}).song,
        keyedFiles: {
          G: unsureCounts.map((unsureCount, index) => ({
            id: `${songId}-${index}`,
            name: 'a.png',
            path: 'p',
            type: 'image/png',
            size: 1,
            createdAt: `${index}`,
            updatedAt: '',
            reading: {
              status: unsureCount > 0 ? 'review' : 'ready',
              key: 'G',
              unsureCount,
              misprintCount: 0,
              ...reading,
            },
          })),
        },
      } as SetlistSong['song'],
    });

  it('should list every chart with unsure chords in playing order, leaving out songs whose key comes first', () => {
    expect(
      listChartsToCheck([
        makeReadSong('first', [2, 0, 1]),
        makeReadSong('sure', [0]),
        makeReadSong('doubtful', [3], { status: 'review', key: 'C' }),
        makeReadSong('last', [1]),
      ])
    ).toEqual([
      { songId: 'first', fileId: 'first-0' },
      { songId: 'first', fileId: 'first-2' },
      { songId: 'last', fileId: 'last-0' },
    ]);
  });
});

describe('computeRowReadiness', () => {
  it('returns no-key when key is missing', () => {
    const result = computeRowReadiness(makeSetlistSong({ key: undefined }));
    expect(result).toEqual({ kind: 'no-key' });
  });

  describe('with a G chart in a set that plays it in E', () => {
    const readG = (
      status?: ChartReadingSummary['status'],
      details: Partial<ChartReadingSummary> = {},
      key = 'E'
    ) =>
      computeRowReadiness(
        makeSetlistSong({
          key,
          song: {
            ...makeSetlistSong({}).song,
            keyedFiles: {
              G: [
                {
                  id: 'f',
                  name: 'a.png',
                  path: 'p',
                  type: 'image/png',
                  size: 1,
                  createdAt: '',
                  updatedAt: '',
                  reading: status && {
                    status,
                    key: 'G',
                    unsureCount: 0,
                    misprintCount: 0,
                    ...details,
                  },
                },
              ],
            },
          } as SetlistSong['song'],
        })
      );

    it.each([
      [undefined, 'wrong-key'],
      ['ready', 'ready'],
      ['reading', 'reading'],
      ['sheet_music', 'wrong-key'],
      ['failed', 'wrong-key'],
    ] as const)('should turn a %s reading into %s', (status, kind) => {
      expect(readG(status)).toEqual({ kind, key: 'E' });
    });

    it('should be ready with chords to check when only chords are unsure', () => {
      expect(readG('review', { unsureCount: 3 })).toEqual({ kind: 'ready', key: 'E', checkCount: 3 });
    });

    it('should count only the chords the page has wrong when it is played in its own key', () => {
      const details = { unsureCount: 3, misprintCount: 2 };

      expect(readG('review', details, 'G')).toEqual({ kind: 'ready', key: 'G', checkCount: 2 });
      expect(readG('review', { unsureCount: 3 }, 'G')).toEqual({ kind: 'ready', key: 'G' });
    });

    it('should not ask for a check nobody can make on a chart with sheet music', () => {
      expect(readG('sheet_music', { misprintCount: 1 }, 'G')).toEqual({ kind: 'ready', key: 'G' });
    });

    it('should ask which key it is when the page and the saved key disagree', () => {
      expect(readG('review', { key: 'C' })).toEqual({ kind: 'which-key', key: 'E' });
      expect(readG('review', { key: 'C' }, 'G')).toEqual({ kind: 'which-key', key: 'G' });
    });
  });

  it('should return no-chart when the song has no chart in any key', () => {
    const result = computeRowReadiness(
      makeSetlistSong({
        key: 'E',
        song: { ...makeSetlistSong({}).song, keyedFiles: {}, files: [] } as SetlistSong['song'],
      })
    );
    expect(result).toEqual({ kind: 'no-chart', key: 'E' });
  });

  it('returns ready when key is set and at least one file exists for that key', () => {
    const result = computeRowReadiness(
      makeSetlistSong({
        key: 'E',
        song: {
          ...makeSetlistSong({}).song,
          keyedFiles: { E: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
        } as SetlistSong['song'],
      })
    );
    expect(result).toEqual({ kind: 'ready', key: 'E' });
  });
});

import { countSongsNeedingAttention } from './setlist-readiness';

describe('countSongsNeedingAttention', () => {
  const chartInE = { id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' };
  const readySong = makeSetlistSong({
    key: 'E',
    song: { ...makeSetlistSong({}).song, keyedFiles: { E: [chartInE] } } as SetlistSong['song'],
  });

  it('should return 0 for an empty setlist', () => {
    expect(countSongsNeedingAttention([])).toBe(0);
  });

  it('should return 0 when every song has a key and a chart in that key', () => {
    expect(countSongsNeedingAttention([readySong, readySong])).toBe(0);
  });

  it('should count songs missing a key or a chart for their key', () => {
    const noKey = makeSetlistSong({ key: undefined });
    const noChart = makeSetlistSong({ key: 'G' });

    expect(countSongsNeedingAttention([readySong, noKey, noChart])).toBe(2);
  });
});

import { buildAppearanceIndex } from './setlist-readiness';
import type { Setlist } from '@/types/setlist';

type SetlistFixtureOverrides = Pick<Setlist, 'id' | 'date'> &
  Partial<Omit<Setlist, 'id' | 'date' | 'songs'>> & {
    songs?: readonly unknown[];
  };

function makeSetlist(overrides: SetlistFixtureOverrides): Setlist {
  return {
    name: 'Test',
    description: '',
    location: '',
    createdAt: '',
    updatedAt: '',
    songs: [],
    ...overrides,
  } as Setlist;
}

// Built from local parts so the fixtures hold in any timezone.
function localIso(year: number, monthIndex: number, day: number, hour = 0): string {
  return new Date(year, monthIndex, day, hour).toISOString();
}

function makePastSong(id: string, key: string | undefined): unknown {
  return { id, songId: 'song-1', order: 0, key, notes: '', sectionOrder: [], song: {} };
}

describe('buildAppearanceIndex', () => {
  const currentId = 'current';
  const currentDate = new Date(2026, 4, 24, 18);

  it('should exclude the current setlist by id', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: currentId,
        date: localIso(2026, 4, 24, 18),
        songs: [makePastSong('a', 'G')],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('should exclude setlists dated after the current setlist', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'future',
        date: localIso(2026, 5, 1),
        songs: [makePastSong('a', 'G')],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('should exclude another setlist on the same local day even when it starts earlier', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'same-day-morning',
        date: localIso(2026, 4, 24, 9),
        songs: [makePastSong('a', 'A')],
      }),
      makeSetlist({
        id: 'same-day-midnight',
        date: localIso(2026, 4, 24),
        songs: [makePastSong('b', 'A')],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('should include a setlist from late the previous local day', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'previous-evening',
        date: localIso(2026, 4, 23, 23),
        songs: [makePastSong('a', 'G')],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, new Date(2026, 4, 24));
    expect(index.get('song-1')?.[0].setlistId).toBe('previous-evening');
  });

  it('should sort appearances by date descending so [0] is most recent', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: localIso(2026, 3, 12),
        songs: [makePastSong('a', 'G')],
      }),
      makeSetlist({
        id: 'recent',
        date: localIso(2026, 4, 10),
        songs: [makePastSong('b', 'E')],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    const appearances = index.get('song-1') ?? [];
    expect(appearances).toHaveLength(2);
    expect(appearances[0].setlistId).toBe('recent');
    expect(appearances[0].key).toBe('E');
    expect(appearances[1].setlistId).toBe('old');
  });

  it('should preserve null keys when past appearance had no key', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: localIso(2026, 3, 12),
        songs: [makePastSong('a', undefined)],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.get('song-1')?.[0].key).toBeNull();
  });
});

import { formatMemoDate } from './setlist-readiness';

describe('formatMemoDate', () => {
  const now = new Date(2026, 4, 20);

  it('should format a same-year date as "MMM d"', () => {
    expect(formatMemoDate(new Date(2026, 3, 12), now)).toBe('Apr 12');
  });

  it('should format a prior-year date as "MMM d, yyyy"', () => {
    expect(formatMemoDate(new Date(2025, 10, 30), now)).toBe('Nov 30, 2025');
  });

  it('should use the local calendar day at both edges of the day', () => {
    expect(formatMemoDate(new Date(2026, 3, 12, 0, 5), now)).toBe('Apr 12');
    expect(formatMemoDate(new Date(2026, 3, 12, 23, 55), now)).toBe('Apr 12');
  });

  it('should compare years in local time', () => {
    const newYearsEve = new Date(2025, 11, 31, 23, 55);
    const newYearsDay = new Date(2026, 0, 1, 0, 5);

    expect(formatMemoDate(newYearsEve, newYearsDay)).toBe('Dec 31, 2025');
    expect(formatMemoDate(newYearsDay, new Date(2026, 0, 1, 23, 55))).toBe('Jan 1');
  });
});

import { computeRowMemo } from './setlist-readiness';
import type { SetlistAppearance, RowMemo } from '@/types/setlist-readiness';

describe('computeRowMemo', () => {
  const now = new Date(2026, 4, 20);

  it('returns new-song heads-up when there are no appearances', () => {
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), [], now);
    expect(memo).toEqual({ kind: 'headsup', variant: 'new-song', text: 'New for the team' });
  });

  it('returns key-changed heads-up when most recent appearance had a different key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date(2026, 3, 12), key: 'G' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({
      kind: 'headsup',
      variant: 'key-changed',
      text: 'Last played Apr 12, in G',
    });
  });

  it('returns neutral memo when most recent appearance had the same key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date(2026, 3, 12), key: 'E' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last played Apr 12' });
  });

  it('returns neutral memo without key when past appearance had no key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date(2026, 3, 12), key: null },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last played Apr 12' });
  });

  it('uses the most recent appearance when multiple exist', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 'recent', date: new Date(2026, 4, 10), key: 'A' },
      { setlistId: 'old', date: new Date(2026, 3, 12), key: 'G' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo.kind).toBe('headsup');
    if (memo.kind === 'headsup') {
      expect(memo.text).toContain('May 10');
      expect(memo.text).toContain('A');
    }
  });
});

import { applyAllNewSuppression } from './setlist-readiness';

describe('applyAllNewSuppression', () => {
  const newSong: RowMemo = { kind: 'headsup', variant: 'new-song', text: 'New for the team' };
  const keyChanged: RowMemo = { kind: 'headsup', variant: 'key-changed', text: 'Last played Apr 12, in G' };
  const neutral: RowMemo = { kind: 'neutral', text: 'Apr 12 · E' };

  it('suppresses every new-song memo when historicalCount < 3 and all memos are new-song', () => {
    const memos = [newSong, newSong, newSong];
    const result = applyAllNewSuppression(memos, 0);
    expect(result.every((memo) => memo.kind === 'none')).toBe(true);
  });

  it('does not suppress when historicalCount >= 3 even if all memos are new-song', () => {
    const memos = [newSong, newSong];
    const result = applyAllNewSuppression(memos, 3);
    expect(result).toEqual(memos);
  });

  it('does not suppress when memos include non-new-song variants', () => {
    const memos = [newSong, keyChanged];
    const result = applyAllNewSuppression(memos, 0);
    expect(result).toEqual(memos);
  });

  it('does not suppress when memos include neutral variants', () => {
    const memos = [newSong, neutral];
    const result = applyAllNewSuppression(memos, 0);
    expect(result).toEqual(memos);
  });

  it('handles empty memos array', () => {
    expect(applyAllNewSuppression([], 0)).toEqual([]);
  });
});
