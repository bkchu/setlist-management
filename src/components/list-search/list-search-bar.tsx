import { ListSearchField } from "@/components/list-search/list-search-field";
import type { ListSearch } from "@/hooks/use-list-search";

interface ListSearchBarProps {
  search: ListSearch;
  /** What the list holds, such as "songs". */
  noun: string;
  totalCount: number;
  matchCount: number;
  isLoading: boolean;
}

/** Search field that stays at the top while the list under it scrolls. */
function ListSearchBar({
  search,
  noun,
  totalCount,
  matchCount,
  isLoading,
}: ListSearchBarProps) {
  return (
    <div
      ref={search.barRef}
      className="sticky top-0 z-10 -mt-4 border-b border-hairline bg-surface-base py-4"
    >
      <ListSearchField
        query={search.query}
        onQueryChange={search.setQuery}
        onCommit={search.saveQuery}
        onMoveToResults={search.moveToResults}
        noun={noun}
        totalCount={totalCount}
        matchCount={isLoading || matchCount === 0 ? null : matchCount}
      />
      <p role="status" className="sr-only">
        {search.shownQuery && !isLoading
          ? `${matchCount} of ${totalCount} ${noun} match`
          : ""}
      </p>
    </div>
  );
}

export { ListSearchBar };
