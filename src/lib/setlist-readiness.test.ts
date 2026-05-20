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
