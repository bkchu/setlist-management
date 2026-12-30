import { describe, expect, it } from 'vitest';
import { splitByMatch } from './text-search';

describe('splitByMatch', () => {
  it('should mark the typed start of each matching word', () => {
    expect(splitByMatch('Holy Holy (Great)', 'hol gr')).toEqual([
      { text: 'Hol', isMatch: true },
      { text: 'y ', isMatch: false },
      { text: 'Hol', isMatch: true },
      { text: 'y (', isMatch: false },
      { text: 'Gr', isMatch: true },
      { text: 'eat)', isMatch: false },
    ]);
  });

  it('should keep an apostrophe inside the marked part', () => {
    expect(splitByMatch('I’m Yours', 'im')).toEqual([
      { text: 'I’m', isMatch: true },
      { text: ' Yours', isMatch: false },
    ]);
  });

  it('should mark a day written with a leading zero', () => {
    expect(splitByMatch('06/07/2026', '6/7')).toEqual([
      { text: '06', isMatch: true },
      { text: '/', isMatch: false },
      { text: '07', isMatch: true },
      { text: '/2026', isMatch: false },
    ]);
  });

  it('should return the whole text unmarked without a match', () => {
    expect(splitByMatch('Holy Forever', 'grace')).toEqual([
      { text: 'Holy Forever', isMatch: false },
    ]);
  });
});
