import { useDeferredValue, useEffect, useMemo } from "react";
import { Plus } from "lucide-react";
import { ListSearchField } from "@/components/list-search/list-search-field";
import { NoMatchText } from "@/components/list-search/no-match-row";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useRowKeys } from "@/hooks/use-row-keys";
import { searchSongs } from "@/lib/song-search";
import { cn } from "@/lib/utils";
import type { Song } from "@/types";
import { SongPickRows } from "./song-pick-rows";

interface SongPickerProps {
  songs: Song[];
  /** Until the songs are here nobody can know whether a new one is a second copy. */
  hasLoaded: boolean;
  hasFailed: boolean;
  takenSongIds: ReadonlySet<string>;
  query: string;
  onQueryChange: (query: string) => void;
  onPick: (song: Song) => void;
  /** Goes on to a new song, for when none of these is the one. */
  onCreate: () => void;
}

/** Finds a song in the library, with a way to create one after the results have been seen. */
function SongPicker({
  songs,
  hasLoaded,
  hasFailed,
  takenSongIds,
  query,
  onQueryChange,
  onPick,
  onCreate,
}: SongPickerProps) {
  const shownQuery = useDeferredValue(query).trim();
  const { entries, isClosestOnly } = useMemo(
    () => searchSongs(songs, shownQuery),
    [songs, shownQuery]
  );
  const { barRef, resultsRef, moveToResults, handleListKeyDown } = useRowKeys();
  const matchCount = isClosestOnly ? 0 : entries.length;

  // The list keeps its scroll position when its rows change, which hides the best matches above the top.
  useEffect(() => {
    if (resultsRef.current) {
      resultsRef.current.scrollTop = 0;
    }
  }, [shownQuery, resultsRef]);

  return (
    <div className="flex min-h-0 min-w-0 flex-col gap-4">
      <div ref={barRef}>
        <ListSearchField
          autoFocus
          query={query}
          onQueryChange={onQueryChange}
          onMoveToResults={moveToResults}
          noun="songs"
          totalCount={songs.length}
          matchCount={!hasLoaded || matchCount === 0 ? null : matchCount}
        />
        <p role="status" className="sr-only">
          {shownQuery && hasLoaded ? `${matchCount} of ${songs.length} songs match` : ""}
        </p>
      </div>

      <div
        ref={resultsRef}
        className="-mx-5 min-h-0 overflow-y-auto overscroll-contain border-y border-hairline"
      >
        {hasFailed && !hasLoaded ? (
          <p role="alert" className="px-5 py-4 text-body text-coral">
            Couldn't load your songs. Check the connection and open this again.
          </p>
        ) : null}
        {!hasFailed && !hasLoaded ? (
          <div className="flex flex-col gap-1.5 px-5 py-3">
            <Skeleton className="h-4 w-3/5" />
            <Skeleton className="h-3 w-2/5" />
          </div>
        ) : null}
        {hasLoaded && songs.length === 0 ? (
          <p className="px-5 py-4 text-body text-fg-muted">Your song library is empty.</p>
        ) : null}
        {hasLoaded && isClosestOnly && songs.length > 0 ? (
          <div className={cn("px-5 py-4", entries.length > 0 && "border-b border-hairline")}>
            <NoMatchText query={shownQuery} noun="song" closestCount={entries.length} />
          </div>
        ) : null}
        <ul onKeyDown={handleListKeyDown}>
          <SongPickRows
            songs={entries}
            takenSongIds={takenSongIds}
            query={isClosestOnly ? "" : shownQuery}
            onPick={onPick}
          />
        </ul>
      </div>

      <Button variant="outline" className="w-full shrink-0" disabled={!hasLoaded} onClick={onCreate}>
        <Plus className="h-3.5 w-3.5 shrink-0" strokeWidth={1.75} />
        <span className="truncate">
          {shownQuery ? `Create “${shownQuery}”` : "Create a new song"}
        </span>
      </Button>
    </div>
  );
}

export { SongPicker };
