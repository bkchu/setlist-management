import { matchSorter } from "match-sorter";
import type { Song } from "@/types";

type SearchableSong = Pick<Song, "title" | "artist">;

interface SongSearchResult<Entry> {
  songs: Entry[];
  /** True when no song matched and `songs` holds only the closest titles. */
  isClosestOnly: boolean;
}

interface TextPart {
  text: string;
  isMatch: boolean;
}

/** Ignoring spaces lets "waymaker" find "Way Maker"; shorter queries would match across unrelated words. */
const MIN_SPACELESS_LENGTH = 6;
/** Loose matching needs only the letters in order, so a couple of letters would come "close" to half the library. */
const MIN_CLOSEST_LENGTH = 4;
const MAX_CLOSEST = 5;
const WORDS_WITH_APOSTROPHES = /[\p{L}\p{N}\p{M}'‘’ʼ`´]+/gu;

/** Reduces text to plain lowercase words; iPads type curly apostrophes and laptops type straight ones. */
function normalize(text: string): string {
  return text
    .replace(/['‘’ʼ`´]/gu, "")
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .toLowerCase();
}

function listQueryWords(query: string): string[] {
  return normalize(query).split(" ").filter(Boolean);
}

function hasEveryWord(text: string, words: string[]): boolean {
  const textWords = text.split(" ");

  return words.every((word) => textWords.some((textWord) => textWord.startsWith(word)));
}

/** Scores a song from 0 (the title starts with the query) to 3 (matched only when spaces are ignored), or null for no match. */
function rankSong(song: SearchableSong, words: string[]): number | null {
  const title = normalize(song.title);
  const titleAndArtist = `${title} ${normalize(song.artist ?? "")}`;
  const spacelessQuery = words.join("");

  if (title.startsWith(words.join(" "))) {
    return 0;
  }

  if (hasEveryWord(title, words)) {
    return 1;
  }

  if (hasEveryWord(titleAndArtist, words)) {
    return 2;
  }

  if (
    spacelessQuery.length >= MIN_SPACELESS_LENGTH &&
    title.replaceAll(" ", "").includes(spacelessQuery)
  ) {
    return 3;
  }

  return null;
}

/** Finds songs by words of the title and artist in any order, best match first; ties keep the order of `songs`. */
function searchSongs<Entry extends SearchableSong>(
  songs: readonly Entry[],
  query: string
): SongSearchResult<Entry> {
  const words = listQueryWords(query);

  if (words.length === 0) {
    return { songs: [...songs], isClosestOnly: false };
  }

  const ranked = songs.flatMap((song) => {
    const rank = rankSong(song, words);

    return rank === null ? [] : [{ song, rank }];
  });

  if (ranked.length > 0) {
    ranked.sort((first, second) => first.rank - second.rank);

    return { songs: ranked.map(({ song }) => song), isClosestOnly: false };
  }

  if (words.join("").length < MIN_CLOSEST_LENGTH) {
    return { songs: [], isClosestOnly: true };
  }

  const closest = matchSorter(songs, words.join(" "), {
    keys: [(song) => normalize(song.title), (song) => normalize(song.artist ?? "")],
  });

  return { songs: closest.slice(0, MAX_CLOSEST), isClosestOnly: true };
}

/** Counts how many characters of `word` make up its first `length` normalized characters. */
function measurePrefix(word: string, length: number): number {
  const characters = [...word];
  const count = characters.findIndex(
    (_, index) => normalize(characters.slice(0, index + 1).join("")).length >= length
  );

  return characters.slice(0, count + 1).join("").length;
}

/** Splits text into the parts that match the query and the parts that don't. */
function splitByMatch(text: string, query: string): TextPart[] {
  const queryWords = listQueryWords(query);
  const parts: TextPart[] = [];
  let shownUpTo = 0;

  for (const { 0: word, index } of text.matchAll(WORDS_WITH_APOSTROPHES)) {
    const matchLength = Math.max(
      0,
      ...queryWords
        .filter((queryWord) => normalize(word).startsWith(queryWord))
        .map((queryWord) => queryWord.length)
    );

    if (matchLength > 0) {
      const end = index + measurePrefix(word, matchLength);

      parts.push({ text: text.slice(shownUpTo, index), isMatch: false });
      parts.push({ text: text.slice(index, end), isMatch: true });
      shownUpTo = end;
    }
  }

  return [...parts, { text: text.slice(shownUpTo), isMatch: false }].filter(
    (part) => part.text !== ""
  );
}

export { searchSongs, splitByMatch };
export type { SongSearchResult, TextPart };
