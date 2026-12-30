import { matchSorter } from "match-sorter";

interface SearchOptions<Entry> {
  getName: (entry: Entry) => string;
  /** More words that find the entry, such as a song's artist. */
  getDetails?: (entry: Entry) => string;
  /** Keeps matches in the order of `entries` instead of putting the best match first. */
  keepsOrder?: boolean;
}

interface SearchResult<Entry> {
  entries: Entry[];
  /** True when nothing matched and `entries` holds only the closest names. */
  isClosestOnly: boolean;
}

interface TextPart {
  text: string;
  isMatch: boolean;
}

/** Ignoring spaces lets "waymaker" find "Way Maker"; shorter queries would match across unrelated words. */
const MIN_SPACELESS_LENGTH = 6;
/** Loose matching needs only the letters in order, so a couple of letters would come "close" to half the list. */
const MIN_CLOSEST_LENGTH = 4;
const MAX_CLOSEST = 5;
const LEADING_ZEROS = /^0+(?=\d)/;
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

/** Splits text into the plain words that searching compares. */
function listWords(text: string): string[] {
  return normalize(text).split(" ").filter(Boolean);
}

function hasEveryWord(text: string, words: string[]): boolean {
  const textWords = text.split(" ");

  return words.every((word) => textWords.some((textWord) => textWord.startsWith(word)));
}

/** Scores an entry from 0 (the name starts with the query) to 3 (matched only when spaces are ignored), or null for no match. */
function rankEntry(name: string, details: string, words: string[]): number | null {
  const spacelessQuery = words.join("");

  if (name.startsWith(words.join(" "))) {
    return 0;
  }

  if (hasEveryWord(name, words)) {
    return 1;
  }

  if (hasEveryWord(`${name} ${details}`, words)) {
    return 2;
  }

  if (
    spacelessQuery.length >= MIN_SPACELESS_LENGTH &&
    name.replaceAll(" ", "").includes(spacelessQuery)
  ) {
    return 3;
  }

  return null;
}

/** Finds entries by the words of their name and details in any order; ties keep the order of `entries`. */
function searchByWords<Entry>(
  entries: readonly Entry[],
  query: string,
  { getName, getDetails = () => "", keepsOrder = false }: SearchOptions<Entry>
): SearchResult<Entry> {
  const words = listWords(query);

  if (words.length === 0) {
    return { entries: [...entries], isClosestOnly: false };
  }

  const ranked = entries.flatMap((entry) => {
    const rank = rankEntry(normalize(getName(entry)), normalize(getDetails(entry)), words);

    return rank === null ? [] : [{ entry, rank }];
  });

  if (ranked.length > 0) {
    if (!keepsOrder) {
      ranked.sort((first, second) => first.rank - second.rank);
    }

    return { entries: ranked.map(({ entry }) => entry), isClosestOnly: false };
  }

  if (words.join("").length < MIN_CLOSEST_LENGTH) {
    return { entries: [], isClosestOnly: true };
  }

  const closest = matchSorter(entries, words.join(" "), {
    keys: [(entry) => normalize(getName(entry)), (entry) => normalize(getDetails(entry))],
  });

  return { entries: closest.slice(0, MAX_CLOSEST), isClosestOnly: true };
}

/** Counts how many characters of `word` make up its first `length` normalized characters. */
function measurePrefix(word: string, length: number): number {
  const characters = [...word];
  const count = characters.findIndex(
    (_, index) => normalize(characters.slice(0, index + 1).join("")).length >= length
  );

  return characters.slice(0, count + 1).join("").length;
}

/** Splits text into the parts that match the query and the parts that don't; "6" also marks the "06" of a written date. */
function splitByMatch(text: string, query: string): TextPart[] {
  const queryWords = listWords(query).map((word) => word.replace(LEADING_ZEROS, ""));
  const parts: TextPart[] = [];
  let shownUpTo = 0;

  for (const { 0: wholeWord, index } of text.matchAll(WORDS_WITH_APOSTROPHES)) {
    const word = wholeWord.replace(LEADING_ZEROS, "");
    const matchLength = Math.max(
      0,
      ...queryWords
        .filter((queryWord) => normalize(word).startsWith(queryWord))
        .map((queryWord) => queryWord.length)
    );

    if (matchLength > 0) {
      const zeroCount = wholeWord.length - word.length;
      const end = index + zeroCount + measurePrefix(word, matchLength);

      parts.push({ text: text.slice(shownUpTo, index), isMatch: false });
      parts.push({ text: text.slice(index, end), isMatch: true });
      shownUpTo = end;
    }
  }

  return [...parts, { text: text.slice(shownUpTo), isMatch: false }].filter(
    (part) => part.text !== ""
  );
}

export { listWords, searchByWords, splitByMatch };
export type { SearchResult };
