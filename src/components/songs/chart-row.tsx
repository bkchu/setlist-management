import {
  ChevronDownIcon,
  ExternalLinkIcon,
  KeyRoundIcon,
  MoreHorizontalIcon,
  MusicIcon,
  PenLineIcon,
  Trash2Icon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isMovable } from "@/lib/chords/chart-key";
import { cn, isImage, isPDF } from "@/lib/utils";
import type { SongFile } from "@/types";

interface ChartRowProps {
  file: SongFile;
  /** A file named after its song has no name worth showing. */
  songTitle: string;
  /** The key its chords are drawn in, while that is not the one it is written in. */
  shownKey?: string;
  isOpen: boolean;
  isReading: boolean;
  hasMarkings: boolean;
  onToggle: () => void;
  onMarkUp: () => void;
  onOpenInTab: () => void;
  onCheckChords: () => void;
  onSetKey: () => void;
  onDelete: () => void;
}

// Kept visible when a long name is cut, so versions stay readable.
const FILE_NAME_TAIL = 10;

/** Strips a name down to what makes it a different one, so "way-maker" is the same as "Way Maker". */
function simplifyName(name: string): string {
  return name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

/** Names what there is to do about a chart's chords, or returns undefined when nobody can work on them. */
function getChordsLabel(file: SongFile): string | undefined {
  if (isMovable(file)) {
    return "Check chords";
  }

  return file.reading?.status === "no_chords" ? "Add chords" : undefined;
}

/** One chart of a song: opens its preview, and holds everything that can be done to the file. */
function ChartRow({
  file,
  songTitle,
  shownKey,
  isOpen,
  isReading,
  hasMarkings,
  onToggle,
  onMarkUp,
  onOpenInTab,
  onCheckChords,
  onSetKey,
  onDelete,
}: ChartRowProps) {
  const hasPages = isPDF(file.name) || isImage(file.name);
  const chordsLabel = getChordsLabel(file);
  // The open chart says below that its key is being found.
  const keyLabel = file.musicalKey
    ? `Chart in ${file.musicalKey}${shownKey ? `, shown in ${shownKey}` : ""}`
    : isReading
      ? isOpen
        ? ""
        : "Finding key"
      : "No key";

  const name = file.name.replace(/\.[a-z]+$/i, "");
  const isNameShown = !keyLabel || simplifyName(name) !== simplifyName(songTitle);

  // Radix leaves the page unclickable when a dialog opens in the same tick its dropdown menu closes.
  const afterMenu = (action: () => void) => () => {
    setTimeout(action, 0);
  };

  return (
    <div
      className={cn(
        "flex items-center border-b border-hairline pr-1 transition-colors duration-fast ease-out-quart",
        isOpen ? "bg-surface-elevated" : "hover:bg-surface-elevated",
      )}
    >
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={onToggle}
        className="flex min-h-12 min-w-0 flex-1 items-center gap-2.5 py-2 pl-3 text-left focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-honey"
      >
        <ChevronDownIcon
          className={cn(
            "h-3.5 w-3.5 shrink-0 text-fg-muted transition-transform duration-fast ease-out-quart motion-reduce:transition-none",
            !isOpen && "-rotate-90",
          )}
          strokeWidth={1.75}
        />
        {keyLabel ? (
          <span className="shrink-0 text-body font-medium text-fg">{keyLabel}</span>
        ) : null}
        {isNameShown ? (
          <span title={file.name} className="flex min-w-0 text-body text-fg-muted">
            <span className="truncate whitespace-pre">{name.slice(0, -FILE_NAME_TAIL)}</span>
            <span className="shrink-0 whitespace-pre">{name.slice(-FILE_NAME_TAIL)}</span>
          </span>
        ) : null}
      </button>

      {hasPages ? (
        <Button
          variant="ghost"
          size="icon"
          className={cn("h-11 w-11 shrink-0", hasMarkings && "text-honey")}
          onClick={onMarkUp}
          aria-label={hasMarkings ? "View markings" : "Mark up chart"}
        >
          <PenLineIcon className="h-4 w-4" strokeWidth={1.75} />
        </Button>
      ) : null}

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            className="h-11 w-11 shrink-0"
            aria-label={`More for ${file.name}`}
          >
            <MoreHorizontalIcon className="h-4 w-4" strokeWidth={1.75} />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          {chordsLabel ? (
            <DropdownMenuItem onSelect={afterMenu(onCheckChords)}>
              <MusicIcon className="h-4 w-4" strokeWidth={1.75} />
              {chordsLabel}
            </DropdownMenuItem>
          ) : null}
          {hasPages ? (
            <DropdownMenuItem onSelect={afterMenu(onSetKey)}>
              <KeyRoundIcon className="h-4 w-4" strokeWidth={1.75} />
              {file.musicalKey ? "Fix key" : "Set key"}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem onSelect={onOpenInTab}>
            <ExternalLinkIcon className="h-4 w-4" strokeWidth={1.75} />
            Open in a new tab
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-coral focus:text-coral"
            onSelect={afterMenu(onDelete)}
          >
            <Trash2Icon className="h-4 w-4" strokeWidth={1.75} />
            Remove chart
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export { ChartRow };
