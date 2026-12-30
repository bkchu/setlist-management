import { memo } from "react";
import type { ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { MoreHorizontal, StarIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useSettings } from "@/hooks/use-settings";
import { groupChartsByKey, listCharts } from "@/lib/chords/chart-key";
import { splitByMatch } from "@/lib/song-search";
import { cn } from "@/lib/utils";
import { AVAILABLE_KEYS } from "@/types";
import type { Song } from "@/types";

const MAX_QUICK_ACCESS_SONGS = 3;

interface SongRowsProps {
  songs: Song[];
  query: string;
  onEdit: (song: Song) => void;
  onDelete: (song: Song) => void;
}

/** Text with the letters that match the search kept bright and the rest dimmed; plain when none match. */
function MatchedText({ text, query }: { text: string; query: string }): ReactNode {
  const parts = splitByMatch(text, query);

  if (!parts.some((part) => part.isMatch)) {
    return text;
  }

  return parts.map((part, index) => (
    <span key={index} className={part.isMatch ? "text-fg" : "text-fg-muted"}>
      {part.text}
    </span>
  ));
}

/** Says which keys a song has charts in, or what is missing. */
function ChartSummary({ song }: { song: Song }) {
  const charts = listCharts(song);
  const writtenKeys = groupChartsByKey(song).map(({ key }) => key);
  const chartKeys = AVAILABLE_KEYS.filter((key) => writtenKeys.includes(key));

  if (charts.length === 0) {
    return <span className="text-coral">No chart</span>;
  }

  if (chartKeys.length > 0) {
    return (
      <span className="text-fg-muted">
        {chartKeys.length === 1 ? "Chart" : "Charts"} in {chartKeys.join(", ")}
      </span>
    );
  }

  return (
    <span className="text-fg-muted">
      {charts.some((chart) => chart.reading?.status === "reading")
        ? "Reading chords"
        : "Chart without a key"}
    </span>
  );
}

/** The rows of the song library. */
function SongRowList({ songs, query, onEdit, onDelete }: SongRowsProps) {
  const { settings, updateOneTouchSongs } = useSettings();
  const quickSongIds = settings.oneTouchSongs.songIds;

  const toggleQuickAccess = async (song: Song) => {
    const isQuick = quickSongIds.includes(song.id);

    if (!isQuick && quickSongIds.length >= MAX_QUICK_ACCESS_SONGS) {
      toast.error(
        `Quick access holds ${MAX_QUICK_ACCESS_SONGS} songs. Remove one first.`
      );
      return;
    }

    try {
      await updateOneTouchSongs(
        isQuick
          ? quickSongIds.filter((songId) => songId !== song.id)
          : [...quickSongIds, song.id]
      );
      toast(isQuick ? "Removed from quick access" : "Added to quick access", {
        description: `${song.title} ${isQuick ? "removed" : "added"}`,
      });
    } catch {
      toast.error("Couldn't update quick access. Try again.");
    }
  };

  return songs.map((song) => {
    const isQuick = quickSongIds.includes(song.id);
    const lastKey = song.keyHistory?.[0]?.key;
    const isArtistMatch = splitByMatch(song.artist ?? "", query).some(
      (part) => part.isMatch
    );

    return (
      <li
        key={song.id}
        className="group flex items-center gap-4 border-b border-hairline pr-2 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated has-[a:focus-visible]:accent-edge has-[a:focus-visible]:bg-surface-elevated"
      >
        <Link
          to="/song/$id"
          params={{ id: song.id }}
          state={{ fromSongs: true }}
          data-song-link
          className="min-w-0 flex-1 scroll-mt-24 py-3 pl-2 outline-hidden"
        >
          <div className="flex min-w-0 flex-col sm:flex-row sm:items-baseline sm:gap-2">
            <span title={song.title} className="block min-w-0 truncate text-title text-fg">
              <MatchedText text={song.title} query={query} />
            </span>
            {song.artist ? (
              <span
                className={cn(
                  "truncate text-label text-fg-muted",
                  // A phone has no room for the artist, unless it is the reason the song is listed.
                  !isArtistMatch && "hidden sm:inline"
                )}
              >
                <span aria-hidden className="hidden sm:inline">
                  ·{" "}
                </span>
                <MatchedText text={song.artist} query={query} />
              </span>
            ) : null}
          </div>
          <div className="mt-0.5 flex items-center gap-2 font-mono text-label text-fg-dim">
            <span>{lastKey ? `Last played in ${lastKey}` : "Never played"}</span>
            <span aria-hidden>·</span>
            <ChartSummary song={song} />
          </div>
        </Link>

        <div className="flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-sm"
            className={cn(
              "transition-opacity",
              isQuick
                ? "text-honey opacity-100 hover:text-honey"
                : "text-fg-muted mouse:opacity-0 mouse:focus-visible:opacity-100 mouse:group-hover:opacity-100"
            )}
            onClick={() => toggleQuickAccess(song)}
            aria-label={`Quick access for ${song.title}`}
            aria-pressed={isQuick}
          >
            <StarIcon
              className="h-3.5 w-3.5"
              strokeWidth={1.75}
              fill={isQuick ? "currentColor" : "none"}
            />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${song.title}`}
                className="mouse:opacity-0 mouse:focus-visible:opacity-100 mouse:group-hover:opacity-100 mouse:data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(song)}>Edit song</DropdownMenuItem>
              <DropdownMenuItem
                className="text-coral focus:text-coral data-highlighted:text-coral"
                onSelect={() => onDelete(song)}
              >
                Delete song
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  });
}

// Every key typed re-renders the page twice, and only the second pass has new rows to draw.
const SongRows = memo(SongRowList);

export { SongRows };
