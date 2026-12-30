import { describe, expect, it } from 'vitest';
import { findSimilarSongs, searchSongs } from './song-search';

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
  return searchSongs(SONGS, query).entries.map((song) => song.title);
}

describe('searchSongs', () => {
  it.each(['', '   ', '!?'])('should return every song in order for the query "%s"', (query) => {
    const result = searchSongs(SONGS, query);

    expect(result.entries).toEqual(SONGS);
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
    expect(result.entries.map((song) => song.title)).toEqual(['Goodness of God']);
  });

  it.each(['zzzz', 'oe'])('should return no songs when nothing is close to "%s"', (query) => {
    expect(searchSongs(SONGS, query)).toEqual({ entries: [], isClosestOnly: true });
  });

  it('should offer no more than five close titles', () => {
    const songs = Array.from({ length: 9 }, () => ({ title: 'Goodness of God', artist: '' }));

    expect(searchSongs(songs, 'goodnss').entries).toHaveLength(5);
  });
});

describe('findSimilarSongs', () => {
  const library = [
    'Glory Glory to the lamb C',
    'Glory Glory to the Lamb',
    'Holy Spirit',
    'Holy Holy Holy',
    'Holy Forever',
    'Joy',
    'Waymaker',
    'Thank You Song',
  ].map((title) => ({ title }));

  function findSimilarTitles(title: string): string[] {
    return findSimilarSongs(library, title).map((song) => song.title);
  }

  it.each([
    ['glory glory to the lamb', ['Glory Glory to the Lamb', 'Glory Glory to the lamb C']],
    ['Holy Spirit You Are Welcome', ['Holy Spirit']],
    ['Way Maker', ['Waymaker']],
    ['Thank you song pg2', ['Thank You Song']],
    ['joy', ['Joy']],
  ])('should find the song that "%s" may be a copy of', (title, similar) => {
    expect(findSimilarTitles(title)).toEqual(similar);
  });

  it.each(['', '!?', 'Holy', 'Joyful Noise', 'Firm Foundation', 'Holy Ground', 'So Holy Holy'])(
    'should not warn about "%s"',
    (title) => {
      expect(findSimilarTitles(title)).toEqual([]);
    }
  );
});
