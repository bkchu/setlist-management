import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { format } from "date-fns";
import { formatDayWithYear } from "@/lib/dates";
import { ArrowRightIcon } from "lucide-react";
import {
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
} from "@/components/ui/hover-card";

const VISIBLE_ENTRIES = 12;

interface KeyHistoryEntry {
  id: string;
  key: string;
  setlistId: string;
  playedAt: string;
  setlistName: string;
}

interface SongKeyHistoryProps {
  keyHistory: KeyHistoryEntry[];
}

/**
 * Key history chips. Hairline border + mono key, sans date. Hover card
 * shows the originating setlist with a jump link.
 */
export function SongKeyHistory({ keyHistory }: SongKeyHistoryProps) {
  const [showAll, setShowAll] = useState(false);

  if (!keyHistory || keyHistory.length === 0) {
    return null;
  }

  const hiddenCount = showAll ? 0 : Math.max(keyHistory.length - VISIBLE_ENTRIES, 0);
  const visibleEntries = showAll ? keyHistory : keyHistory.slice(0, VISIBLE_ENTRIES);

  return (
    <div className="flex flex-wrap gap-1.5">
      {visibleEntries.map((entry) => (
        <HoverCard key={entry.id} openDelay={200} closeDelay={100}>
          <HoverCardTrigger asChild>
            <Link
              to="/setlist/$id"
              params={{ id: entry.setlistId }}
              className="group inline-flex items-center gap-2 rounded-sm border border-hairline px-2 py-1 touch:min-h-11 touch:px-3 transition-colors duration-fast ease-out-quart hover:border-hairline-strong hover:bg-surface-elevated"
            >
              <span className="font-mono text-label text-fg">{entry.key}</span>
              <span className="font-mono text-label text-fg-dim group-hover:text-fg-muted">
                {formatDayWithYear(new Date(entry.playedAt), "MMM d")}
              </span>
            </Link>
          </HoverCardTrigger>
          <HoverCardContent
            side="top"
            className="w-60 border border-hairline bg-surface-overlay text-fg shadow-ambient-low"
          >
            <p className="text-title text-fg line-clamp-1">
              {entry.setlistName}
            </p>
            <p className="mt-1 text-label text-fg-muted font-mono">
              {format(new Date(entry.playedAt), "EEE · MMM d, yyyy")}
            </p>
            <p className="mt-2 inline-flex items-center gap-1 text-label text-honey">
              View setlist <ArrowRightIcon className="h-3 w-3" strokeWidth={1.75} />
            </p>
          </HoverCardContent>
        </HoverCard>
      ))}
      {hiddenCount > 0 ? (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="inline-flex items-center rounded-sm px-2 py-1 touch:min-h-11 touch:px-3 font-mono text-label text-fg-muted transition-colors duration-fast ease-out-quart hover:text-fg"
        >
          Show {hiddenCount} more
        </button>
      ) : null}
    </div>
  );
}
