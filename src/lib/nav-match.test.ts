import { describe, it, expect } from 'vitest';
import { isNavItemActive } from './nav-match';

const SETLIST_PREFIXES = ['/setlists', '/setlist'];
const SONG_PREFIXES = ['/songs', '/song'];

describe('isNavItemActive', () => {
  it('should match the list route itself', () => {
    expect(isNavItemActive('/setlists', SETLIST_PREFIXES)).toBe(true);
    expect(isNavItemActive('/songs', SONG_PREFIXES)).toBe(true);
  });

  it('should match a detail route under the singular prefix', () => {
    expect(isNavItemActive('/setlist/abc-123', SETLIST_PREFIXES)).toBe(true);
    expect(isNavItemActive('/song/abc-123', SONG_PREFIXES)).toBe(true);
  });

  it('should not match a sibling section', () => {
    expect(isNavItemActive('/song/abc-123', SETLIST_PREFIXES)).toBe(false);
    expect(isNavItemActive('/setlist/abc-123', SONG_PREFIXES)).toBe(false);
    expect(isNavItemActive('/settings', SETLIST_PREFIXES)).toBe(false);
  });

  it('should not match a path that only shares leading characters', () => {
    expect(isNavItemActive('/songbook', SONG_PREFIXES)).toBe(false);
    expect(isNavItemActive('/setlists-archive', SETLIST_PREFIXES)).toBe(false);
  });

  it('should match the home prefix only on the exact root path', () => {
    expect(isNavItemActive('/', ['/'])).toBe(true);
    expect(isNavItemActive('/songs', ['/'])).toBe(false);
    expect(isNavItemActive('/setlist/abc-123', ['/'])).toBe(false);
  });
});
