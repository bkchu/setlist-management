import { describe, it, expect } from 'vitest';
import { filterPaletteEntries } from './palette-filter';

interface SongEntry {
  id: string;
  title: string;
  artist: string;
}

function makeSongs(count: number): SongEntry[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `song-${index}`,
    title: `Hymn ${index}`,
    artist: 'Traditional',
  }));
}

const getSongText = (song: SongEntry) => `${song.title} ${song.artist}`;

describe('filterPaletteEntries', () => {
  it('should return the first `limit` entries in order when the query is empty', () => {
    const result = filterPaletteEntries(makeSongs(80), {
      query: '',
      getSearchText: getSongText,
      limit: 50,
    });

    expect(result).toHaveLength(50);
    expect(result[0].id).toBe('song-0');
    expect(result[49].id).toBe('song-49');
  });

  it('should treat a whitespace-only query as empty', () => {
    const result = filterPaletteEntries(makeSongs(5), {
      query: '   ',
      getSearchText: getSongText,
      limit: 3,
    });

    expect(result.map((song) => song.id)).toEqual(['song-0', 'song-1', 'song-2']);
  });

  it('should find an entry that sits beyond the render limit', () => {
    const songs = [
      ...makeSongs(120),
      { id: 'late', title: 'Way Maker', artist: 'Sinach' },
    ];

    const result = filterPaletteEntries(songs, {
      query: 'way maker',
      getSearchText: getSongText,
      limit: 50,
    });

    expect(result.map((song) => song.id)).toEqual(['late']);
  });

  it('should apply the limit after filtering', () => {
    const result = filterPaletteEntries(makeSongs(120), {
      query: 'hymn',
      getSearchText: getSongText,
      limit: 50,
    });

    expect(result).toHaveLength(50);
  });

  it('should match on secondary text such as the artist', () => {
    const songs = [
      { id: 'one', title: 'Goodness of God', artist: 'Bethel Music' },
      { id: 'two', title: 'Holy Forever', artist: 'Chris Tomlin' },
    ];

    const result = filterPaletteEntries(songs, {
      query: 'tomlin',
      getSearchText: getSongText,
    });

    expect(result.map((song) => song.id)).toEqual(['two']);
  });

  it('should match any of several search strings', () => {
    const actions = [
      { id: 'new-setlist', label: 'New setlist', keywords: ['create'] },
      { id: 'settings', label: 'Settings', keywords: ['preferences', 'team'] },
    ];

    const result = filterPaletteEntries(actions, {
      query: 'pref',
      getSearchText: (action) => [action.label, ...action.keywords],
    });

    expect(result.map((action) => action.id)).toEqual(['settings']);
  });

  it('should return nothing when no entry matches', () => {
    const result = filterPaletteEntries(makeSongs(10), {
      query: 'zzzz',
      getSearchText: getSongText,
    });

    expect(result).toEqual([]);
  });
});
