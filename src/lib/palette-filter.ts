import { matchSorter } from "match-sorter";

interface PaletteFilterOptions<Entry> {
  query: string;
  getSearchText: (entry: Entry) => string | string[];
  limit?: number;
}

function filterPaletteEntries<Entry>(
  entries: readonly Entry[],
  { query, getSearchText, limit = Infinity }: PaletteFilterOptions<Entry>
): Entry[] {
  const trimmedQuery = query.trim();

  if (trimmedQuery === "") {
    return entries.slice(0, limit);
  }

  return matchSorter(entries, trimmedQuery, { keys: [getSearchText] }).slice(
    0,
    limit
  );
}

export { filterPaletteEntries };
export type { PaletteFilterOptions };
