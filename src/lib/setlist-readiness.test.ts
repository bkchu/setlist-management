import { describe, it, expect } from 'vitest';
import { computeRowReadiness } from './setlist-readiness';
import type { SetlistSong } from '@/types/song';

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

describe('computeRowReadiness', () => {
  it('returns no-key when key is missing', () => {
    const result = computeRowReadiness(makeSetlistSong({ key: undefined }));
    expect(result).toEqual({ kind: 'no-key' });
  });

  it('returns no-chart when key is set but no files exist for that key', () => {
    const result = computeRowReadiness(
      makeSetlistSong({
        key: 'E',
        song: {
          ...makeSetlistSong({}).song,
          keyedFiles: { G: [{ id: 'f', name: 'a.png', path: 'p', type: 'image/png', size: 1, createdAt: '', updatedAt: '' }] },
        } as SetlistSong['song'],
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

describe('buildAppearanceIndex', () => {
  const currentId = 'current';
  const currentDate = new Date('2026-05-24');

  it('excludes the current setlist by id', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: currentId,
        date: '2026-05-24',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('excludes setlists dated at or after the current setlist', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'future',
        date: '2026-06-01',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
      makeSetlist({
        id: 'same-day',
        date: '2026-05-24',
        songs: [{ id: 'b', songId: 'song-1', order: 0, key: 'A', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.has('song-1')).toBe(false);
  });

  it('sorts appearances by date descending so [0] is most recent', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: '2026-04-12',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: 'G', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
      makeSetlist({
        id: 'recent',
        date: '2026-05-10',
        songs: [{ id: 'b', songId: 'song-1', order: 0, key: 'E', notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    const appearances = index.get('song-1') ?? [];
    expect(appearances).toHaveLength(2);
    expect(appearances[0].setlistId).toBe('recent');
    expect(appearances[0].key).toBe('E');
    expect(appearances[1].setlistId).toBe('old');
  });

  it('preserves null keys when past appearance had no key', () => {
    const setlists: Setlist[] = [
      makeSetlist({
        id: 'old',
        date: '2026-04-12',
        songs: [{ id: 'a', songId: 'song-1', order: 0, key: undefined, notes: '', sectionOrder: [], song: {} as Setlist['songs'][number]['song'] }],
      }),
    ];
    const index = buildAppearanceIndex(setlists, currentId, currentDate);
    expect(index.get('song-1')?.[0].key).toBeNull();
  });
});

import { formatMemoDate } from './setlist-readiness';

describe('formatMemoDate', () => {
  it('formats same-year date as "MMM d"', () => {
    const date = new Date('2026-04-12');
    const now = new Date('2026-05-20');
    expect(formatMemoDate(date, now)).toBe('Apr 12');
  });

  it('formats prior-year date as "MMM d, yyyy"', () => {
    const date = new Date('2025-11-30');
    const now = new Date('2026-05-20');
    expect(formatMemoDate(date, now)).toBe('Nov 30, 2025');
  });
});

import { computeRowMemo } from './setlist-readiness';
import type { SetlistAppearance, RowMemo } from '@/types/setlist-readiness';

describe('computeRowMemo', () => {
  const now = new Date('2026-05-20');

  it('returns new-song heads-up when there are no appearances', () => {
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), [], now);
    expect(memo).toEqual({ kind: 'headsup', variant: 'new-song', text: 'New for the team' });
  });

  it('returns key-changed heads-up when most recent appearance had a different key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: 'G' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({
      kind: 'headsup',
      variant: 'key-changed',
      text: 'Last Apr 12, in G → now E',
    });
  });

  it('returns neutral memo when most recent appearance had the same key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: 'E' },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last Apr 12, in E' });
  });

  it('returns neutral memo without key when past appearance had no key', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 's1', date: new Date('2026-04-12'), key: null },
    ];
    const memo = computeRowMemo(makeSetlistSong({ key: 'E' }), appearances, now);
    expect(memo).toEqual({ kind: 'neutral', text: 'Last Apr 12' });
  });

  it('uses the most recent appearance when multiple exist', () => {
    const appearances: SetlistAppearance[] = [
      { setlistId: 'recent', date: new Date('2026-05-10'), key: 'A' },
      { setlistId: 'old', date: new Date('2026-04-12'), key: 'G' },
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
  const keyChanged: RowMemo = { kind: 'headsup', variant: 'key-changed', text: 'Last Apr 12, in G → now E' };
  const neutral: RowMemo = { kind: 'neutral', text: 'Last Apr 12, in E' };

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
