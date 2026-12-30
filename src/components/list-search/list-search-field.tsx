import { useRef } from "react";
import type { KeyboardEvent } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { MAX_TITLE_LENGTH } from "@/lib/limits";

interface ListSearchFieldProps {
  query: string;
  onQueryChange: (query: string) => void;
  /** The person left the field, so what they typed is final for now. */
  onCommit?: (query: string) => void;
  /** Enter or the down arrow: move on to the results. */
  onMoveToResults: () => void;
  /** What the list holds, such as "songs". */
  noun: string;
  totalCount: number;
  /** Rows that match, or null when there is nothing to count. */
  matchCount: number | null;
  autoFocus?: boolean;
}

/** Search box that narrows the list under it. */
function ListSearchField({
  query,
  onQueryChange,
  onCommit,
  onMoveToResults,
  noun,
  totalCount,
  matchCount,
  autoFocus,
}: ListSearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  const handleKeyDown = (eventArgs: KeyboardEvent<HTMLInputElement>) => {
    // Enter also picks a word in Asian-language keyboards; Safari marks that key press only with code 229.
    if (eventArgs.nativeEvent.isComposing || eventArgs.nativeEvent.keyCode === 229) {
      return;
    }

    if (eventArgs.key === "Enter" || eventArgs.key === "ArrowDown") {
      eventArgs.preventDefault();
      onMoveToResults();
    }

    if (eventArgs.key === "Escape") {
      eventArgs.preventDefault();

      if (query) {
        onQueryChange("");
      } else {
        inputRef.current?.blur();
      }
    }
  };

  const handleClear = () => {
    onQueryChange("");
    inputRef.current?.focus();
  };

  return (
    <div role="search" className="relative">
      <SearchIcon
        aria-hidden
        className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-fg-dim touch:h-[18px] touch:w-[18px]"
        strokeWidth={1.75}
      />
      <Input
        ref={inputRef}
        type="search"
        enterKeyHint="search"
        aria-label={`Search ${noun}`}
        placeholder={totalCount > 0 ? `Search ${totalCount} ${noun}` : `Search ${noun}`}
        value={query}
        maxLength={MAX_TITLE_LENGTH}
        autoFocus={autoFocus}
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        className="pl-9 pr-28 touch:pl-10 touch:pr-32 [&::-webkit-search-cancel-button]:hidden"
        onChange={(eventArgs) => onQueryChange(eventArgs.target.value)}
        onBlur={() => onCommit?.(query)}
        onKeyDown={handleKeyDown}
      />
      {query ? (
        <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-px">
          {matchCount === null ? null : (
            <span
              aria-hidden
              className="pointer-events-none text-mono tabular-nums text-fg-muted"
            >
              {matchCount} of {totalCount}
            </span>
          )}
          <Button
            variant="ghost"
            size="icon"
            aria-label="Clear search"
            className="hover:bg-transparent"
            onClick={handleClear}
          >
            <XIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export { ListSearchField };
