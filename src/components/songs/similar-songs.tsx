import { useDeferredValue, useMemo } from "react";
import { findSimilarSongs } from "@/lib/song-search";
import type { Song } from "@/types";
import { SongPickRows } from "./song-pick-rows";

interface SongLibrary {
  songs: Song[];
  takenSongIds?: ReadonlySet<string>;
  /** Says what picking a song does, such as "Pick it to open it." */
  hint: string;
  onPick: (song: Song) => void;
}

interface SimilarSongsProps {
  title: string;
  library: SongLibrary;
}

/** Shows the songs a new one may be a second copy of, while its title is typed. */
function SimilarSongs({ title, library }: SimilarSongsProps) {
  const { songs, takenSongIds, hint, onPick } = library;
  const shownTitle = useDeferredValue(title);
  const similarSongs = useMemo(
    () => findSimilarSongs(songs, shownTitle),
    [songs, shownTitle]
  );
  const canPick = similarSongs.some((song) => !takenSongIds?.has(song.id));

  return (
    <div role="status">
      {similarSongs.length > 0 ? (
        <div className="flex flex-col gap-2">
          <p className="text-body text-fg-muted">
            You may already have this song.{canPick ? ` ${hint}` : ""}
          </p>
          <ul className="overflow-hidden rounded-md border border-hairline">
            <SongPickRows songs={similarSongs} takenSongIds={takenSongIds} onPick={onPick} />
          </ul>
        </div>
      ) : null}
    </div>
  );
}

export { SimilarSongs };
export type { SongLibrary };
