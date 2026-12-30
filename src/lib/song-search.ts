import { searchByWords } from "@/lib/text-search";
import type { SearchResult } from "@/lib/text-search";
import type { Song } from "@/types";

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

export { searchSongs };
