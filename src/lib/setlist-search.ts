import { format } from "date-fns";
import { formatRelativeDay } from "@/lib/dates";
import { searchByWords } from "@/lib/text-search";
import type { SearchResult } from "@/lib/text-search";
import type { Setlist } from "@/types";

interface SetlistSearchResult<Entry> extends SearchResult<Entry> {
  /** Ids of the setlists whose name alone doesn't match. */
  foundByDateIds: ReadonlySet<string>;
}

const NUMERIC_DATE = /(?<!\d)(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{0,4}))?(?!\d)/g;

/** Turns each date like "06/07/2026" into one word, so it also matches "6/7/26" and never "7/6". */
function joinNumericDates(text: string): string {
  return text.replace(
    NUMERIC_DATE,
    (_, month: string, day: string, year: string | undefined) => {
      // Halfway through typing "6/07" the day is "0", which is not a day yet.
      const monthAndDay = `${Number(month)}x${Number(day) || ""}`;

      return year === undefined ? monthAndDay : `${monthAndDay}x${year.replace(/^20/, "")}`;
    }
  );
}

/** Lists the words of a name, reading "10.30" and "9-11" both as dates and as plain numbers because they can be times. */
function describeName({ name }: Pick<Setlist, "name">): string {
  const withoutYears = name.replace(
    NUMERIC_DATE,
    (match, month: string, day: string, year: string | undefined) =>
      year ? `${month} ${day} ` : match
  );

  return `${joinNumericDates(name)} ${withoutYears}`;
}

/** Lists the words a setlist's date can be found by, as people say it and as they write it in numbers. */
function describeDate(date: Date, query: string): string {
  // Someone typing "march 20" means the day; as the start of "2026" it would match every setlist of the year.
  const year = /\d{3}/.test(query) ? format(date, "yyyy") : "";

  return [
    format(date, "EEEE MMMM d MM dd"),
    year,
    joinNumericDates(format(date, "M/d/yy")),
    formatRelativeDay(date) ?? "",
  ].join(" ");
}

/** Finds setlists by words of the name and date, in the order given. */
function searchSetlists<Entry extends Pick<Setlist, "id" | "name" | "date">>(
  setlists: readonly Entry[],
  query: string
): SetlistSearchResult<Entry> {
  const joinedQuery = joinNumericDates(query);

  const result = searchByWords(setlists, joinedQuery, {
    getName: describeName,
    getDetails: (setlist) => describeDate(new Date(setlist.date), query),
    keepsOrder: true,
  });

  if (result.isClosestOnly) {
    // Loose matching needs only the characters in order, so for "12/2" it would call "4/12/2026" close.
    const closest = /\d/.test(query)
      ? []
      : searchByWords(setlists, query, { getName: (setlist) => setlist.name }).entries;

    return { entries: closest, isClosestOnly: true, foundByDateIds: new Set() };
  }

  const byName = searchByWords(result.entries, joinedQuery, {
    getName: describeName,
  });
  const foundByNameIds = new Set(
    byName.isClosestOnly ? [] : byName.entries.map((setlist) => setlist.id)
  );
  const foundByDateIds = new Set(
    result.entries.map((setlist) => setlist.id).filter((id) => !foundByNameIds.has(id))
  );

  return { ...result, foundByDateIds };
}

export { searchSetlists };
