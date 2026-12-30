import { memo } from "react";
import { Link } from "@tanstack/react-router";
import { format, isBefore, startOfDay } from "date-fns";
import { MoreHorizontal } from "lucide-react";
import { MatchedText } from "@/components/list-search/matched-text";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatRelativeDay } from "@/lib/dates";
import { pluralize } from "@/lib/pluralize";
import { cn } from "@/lib/utils";
import type { Setlist } from "@/types";

interface SetlistRowsProps {
  setlists: Setlist[];
  query: string;
  /** Setlists the search found by their date, which their rows then show brighter. */
  foundByDateIds: ReadonlySet<string>;
  onEdit: (setlist: Setlist) => void;
  onDelete: (setlist: Setlist) => void;
}

/** The rows of the setlist list. */
function SetlistRowList({
  setlists,
  query,
  foundByDateIds,
  onEdit,
  onDelete,
}: SetlistRowsProps) {
  // Results come from different years, so a day and month alone could mean either.
  const showsWholeDate = query !== "";

  return setlists.map((setlist) => {
    const date = new Date(setlist.date);
    const relativeDay = formatRelativeDay(date);
    const isUpcoming = !isBefore(date, startOfDay(new Date()));
    const isEmpty = setlist.songs.length === 0;
    const wholeDate = format(date, "EEE, MMM d, yyyy");
    const wholeDateColor = foundByDateIds.has(setlist.id) ? "text-fg" : "text-fg-muted";

    return (
      <li
        key={setlist.id}
        className="group flex items-center gap-2 border-b border-hairline pr-1.5 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated has-[a:focus-visible]:accent-edge has-[a:focus-visible]:bg-surface-elevated sm:gap-3 sm:pr-2"
      >
        <Link
          to="/setlist/$id"
          params={{ id: setlist.id }}
          state={{ fromList: true }}
          data-row-link
          className="flex min-w-0 flex-1 scroll-mt-24 items-center gap-2 self-stretch py-3 pl-1.5 outline-hidden sm:gap-3 sm:pl-2"
        >
          <span className="min-w-0 flex-1">
            <span title={setlist.name} className="block truncate text-title text-fg">
              <MatchedText text={setlist.name} query={query} />
            </span>
            {showsWholeDate ? (
              <span className={cn("block text-mono sm:hidden", wholeDateColor)}>
                {wholeDate}
              </span>
            ) : null}
          </span>

          <span
            className={cn(
              "shrink-0 whitespace-nowrap font-mono text-label tabular-nums",
              isEmpty ? "text-coral" : "text-fg-dim"
            )}
          >
            {isEmpty ? "empty" : pluralize(setlist.songs.length, "song")}
          </span>

          {showsWholeDate ? (
            <span
              className={cn(
                "hidden w-36 shrink-0 whitespace-nowrap text-right text-mono sm:block",
                wholeDateColor
              )}
            >
              {wholeDate}
            </span>
          ) : (
            <span
              className={cn(
                "min-w-12 shrink-0 whitespace-nowrap text-right text-mono sm:min-w-16",
                relativeDay && isUpcoming ? "text-honey" : "text-fg-muted"
              )}
            >
              {relativeDay ?? format(date, "MMM d")}
            </span>
          )}
        </Link>

        <div className="shrink-0 py-3">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Actions for ${setlist.name}`}
                className="mouse:opacity-0 mouse:focus-visible:opacity-100 mouse:group-hover:opacity-100 mouse:data-[state=open]:opacity-100"
              >
                <MoreHorizontal className="h-3.5 w-3.5" strokeWidth={1.75} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onSelect={() => onEdit(setlist)}>
                Edit details
              </DropdownMenuItem>
              <DropdownMenuItem
                className="text-coral focus:text-coral data-highlighted:text-coral"
                onSelect={() => onDelete(setlist)}
              >
                Delete setlist
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </li>
    );
  });
}

// Every key typed re-renders the page twice, and only the second pass has new rows to draw.
const SetlistRows = memo(SetlistRowList);

export { SetlistRows };
