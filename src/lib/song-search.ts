import { listWords, searchByWords } from "@/lib/text-search";
import type { SearchResult } from "@/lib/text-search";
import type { Song } from "@/types";

/** One short word, such as "Holy" or "Joy", is in too many titles to say anything about them. */
const MIN_SIMILAR_LENGTH = 6;
const MAX_SIMILAR = 3;

/** Measures the different words, because "Holy Holy Holy" says no more than "Holy". */
function measureWords(words: string[]): number {
  return [...new Set(words)].join("").length;
}

/** Finds songs by words of the title and artist, best match first. */
function searchSongs<Entry extends Pick<Song, "title" | "artist">>(
  songs: readonly Entry[],
  query: string
): SearchResult<Entry> {
  return searchByWords(songs, query, {
    getName: (song) => song.title,
    getDetails: (song) => song.artist ?? "",
  });
}

/** Lists the songs that may be the one with this title: the same title, or one that holds all the words of the other. */
function findSimilarSongs<Entry extends Pick<Song, "title">>(
  songs: readonly Entry[],
  title: string
): Entry[] {
  const words = listWords(title);
  const spacelessTitle = words.join("");
  const sameTitle = songs.filter((song) => listWords(song.title).join("") === spacelessTitle);

  if (words.length === 0 || spacelessTitle.length < MIN_SIMILAR_LENGTH) {
    return words.length === 0 ? [] : sameTitle.slice(0, MAX_SIMILAR);
  }

  const longer = searchByWords(songs, title, { getName: (song) => song.title });
  const shorter = songs.filter((song) => {
    const songWords = listWords(song.title);

    return (
      measureWords(songWords) >= MIN_SIMILAR_LENGTH &&
      songWords.every((word) => words.includes(word))
    );
  });

  return [
    ...new Set([...sameTitle, ...(longer.isClosestOnly ? [] : longer.entries), ...shorter]),
  ].slice(0, MAX_SIMILAR);
}

export { findSimilarSongs, searchSongs };
