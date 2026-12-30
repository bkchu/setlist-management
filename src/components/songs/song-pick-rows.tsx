import { memo } from "react";
import { MatchedText } from "@/components/list-search/matched-text";
import { formatDayWithYear } from "@/lib/dates";
import { listPlayedKeys } from "@/lib/played-keys";
import type { Song } from "@/types";
import { ChartSummary } from "./chart-summary";

interface SongPickRowsProps {
  songs: Song[];
  /** Songs that are already in the setlist, which show up but can't be picked. */
  takenSongIds?: ReadonlySet<string>;
  query?: string;
  onPick: (song: Song) => void;
}

interface SongPickLabelProps {
  song: Song;
  query: string;
  isTaken?: boolean;
}

/** What tells one song from another with nearly the same title: who it's by, when it was played and its charts. */
function SongPickLabel({ song, query, isTaken }: SongPickLabelProps) {
  const [lastPlayed] = listPlayedKeys(song);

  return (
    <>
      <span className="line-clamp-2 text-title text-fg">
        <MatchedText text={song.title} query={query} />
        {song.artist.trim() ? (
          <span className="text-label text-fg-muted">
            {" ·\u00a0"}
            <MatchedText text={song.artist} query={query} />
          </span>
        ) : null}
      </span>
      {isTaken ? (
        <span className="mt-0.5 block text-label text-fg-muted">In this setlist</span>
      ) : (
        <span className="mt-0.5 flex flex-wrap items-center gap-x-3 font-mono text-label text-fg-dim">
          <span>
            {lastPlayed
              ? `Last played ${formatDayWithYear(new Date(lastPlayed.playedAt), "MMM d")} in ${lastPlayed.key}`
              : "Never played"}
          </span>
          <ChartSummary song={song} />
        </span>
      )}
    </>
  );
}

/** Songs to pick one from. */
function SongPickRowList({ songs, takenSongIds, query = "", onPick }: SongPickRowsProps) {
  return songs.map((song) =>
    takenSongIds?.has(song.id) ? (
      <li key={song.id} className="border-b border-hairline px-5 py-3 last:border-b-0">
        <SongPickLabel isTaken song={song} query={query} />
      </li>
    ) : (
      <li
        key={song.id}
        className="border-b border-hairline transition-colors duration-fast ease-out-quart last:border-b-0 hover:bg-surface-elevated has-[button:focus-visible]:accent-edge has-[button:focus-visible]:bg-surface-elevated"
      >
        <button
          type="button"
          data-row-link
          className="block w-full px-5 py-3 text-left outline-hidden active:bg-surface-elevated"
          onClick={() => onPick(song)}
        >
          <SongPickLabel song={song} query={query} />
        </button>
      </li>
    )
  );
}

// Every key typed re-renders the list twice, and only the second pass has new rows to draw.
const SongPickRows = memo(SongPickRowList);

export { SongPickRows };
