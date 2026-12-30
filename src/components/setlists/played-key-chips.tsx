import { Button } from "@/components/ui/button";
import { formatDayWithYear } from "@/lib/dates";
import { listPlayedKeys } from "@/lib/played-keys";
import { cn } from "@/lib/utils";
import type { Song } from "@/types";

const MAX_KEYS = 3;

interface PlayedKeyChipsProps {
  song: Song;
  selectedKey: string;
  onSelectKey: (key: string) => void;
}

/** The keys the team last played a song in, to pick one again. */
function PlayedKeyChips({ song, selectedKey, onSelectKey }: PlayedKeyChipsProps) {
  const playedKeys = listPlayedKeys(song).slice(0, MAX_KEYS);

  if (playedKeys.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-label text-fg-muted">Played before in</span>
      {playedKeys.map(({ key, playedAt }) => (
        <Button
          key={key}
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={selectedKey === key}
          className={cn(
            "font-mono",
            // The keys under this mark the picked one in the accent, which is loud enough once.
            selectedKey === key ? "border-hairline-strong" : "text-fg-muted"
          )}
          onClick={() => onSelectKey(key)}
        >
          {key}
          <span className="text-label text-fg-muted">
            {formatDayWithYear(new Date(playedAt), "MMM d")}
          </span>
        </Button>
      ))}
    </div>
  );
}

export { PlayedKeyChips };
