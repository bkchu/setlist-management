import { describe, expect, it } from 'vitest';
import { searchSongs, splitByMatch } from './song-search';

const SONGS = [
  { title: 'There is none like you', artist: '' },
  { title: 'I Enter The Holy of Holies', artist: '' },
  { title: 'Holy Forever', artist: 'Chris Tomlin' },
  { title: 'I’m Yours', artist: '' },
  { title: "Refiner's Fire", artist: '' },
  { title: 'Lord You’re Beautiful', artist: 'Keith Green' },
  { title: 'Waymaker Key Test', artist: '' },
  { title: 'Way Maker', artist: 'Sinach' },
  { title: 'Goodness of God', artist: 'Bethel' },
  { title: 'Great Are You Lord', artist: 'All Sons &Daughters' },
  { title: 'Santo Señor', artist: '' },
];

function findTitles(query: string): string[] {
  return searchSongs(SONGS, query).songs.map((song) => song.title);
}

describe('searchSongs', () => {
  it.each(['', '   ', '!?'])('should return every song in order for the query "%s"', (query) => {
    const result = searchSongs(SONGS, query);

    expect(result.songs).toEqual(SONGS);
    expect(result.isClosestOnly).toBe(false);
  });

  it.each([
    ["I'm yours", 'I’m Yours'],
    ['im yours', 'I’m Yours'],
    ['i´m yours', 'I’m Yours'],
    ['refiner’s fire', "Refiner's Fire"],
    ['senor', 'Santo Señor'],
    ['sons and daughters', 'Great Are You Lord'],
  ])('should match "%s" to "%s" whatever the apostrophes, accents and signs', (query, title) => {
    expect(findTitles(query)).toEqual([title]);
  });

  it('should match words in any order across title and artist', () => {
    expect(findTitles('beautiful lord')).toEqual(['Lord You’re Beautiful']);
    expect(findTitles('tomlin holy')).toEqual(['Holy Forever']);
  });

  it('should match only the start of a word and put titles that start with the query first', () => {
    expect(findTitles('holy')).toEqual(['Holy Forever', 'I Enter The Holy of Holies']);
  });

  it('should find a title whose words are joined or split differently', () => {
    expect(findTitles('way maker')).toEqual(['Way Maker', 'Waymaker Key Test']);
    expect(findTitles('waymaker')).toEqual(['Waymaker Key Test', 'Way Maker']);
  });

  it('should say so when it can only offer the closest titles', () => {
    const result = searchSongs(SONGS, 'goodnss of god');

    expect(result.isClosestOnly).toBe(true);
    expect(result.songs.map((song) => song.title)).toEqual(['Goodness of God']);
  });

  it.each(['zzzz', 'oe'])('should return no songs when nothing is close to "%s"', (query) => {
    expect(searchSongs(SONGS, query)).toEqual({ songs: [], isClosestOnly: true });
  });

  it('should offer no more than five close titles', () => {
    const songs = Array.from({ length: 9 }, () => ({ title: 'Goodness of God', artist: '' }));

    expect(searchSongs(songs, 'goodnss').songs).toHaveLength(5);
  });
});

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

  it('should return the whole text unmarked without a match', () => {
    expect(splitByMatch('Holy Forever', 'grace')).toEqual([
      { text: 'Holy Forever', isMatch: false },
    ]);
  });
});
