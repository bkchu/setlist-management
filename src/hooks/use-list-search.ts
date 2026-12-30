import { useDeferredValue, useEffect, useRef } from "react";
import { useListQuery } from "@/hooks/use-list-query";
import { useRowKeys } from "@/hooks/use-row-keys";

/** Runs the search of a page that lists things: the query, the scroll position and moving between rows marked `data-row-link`. */
function useListSearch() {
  const { query, setQuery, saveQuery } = useListQuery();
  const shownQuery = useDeferredValue(query).trim();
  const { barRef, resultsRef, moveToResults, handleListKeyDown } = useRowKeys();
  const scrolledForRef = useRef(shownQuery);

  // Someone who searches from far down the list would otherwise be left past the end of the results.
  useEffect(() => {
    if (scrolledForRef.current === shownQuery) {
      return;
    }

    scrolledForRef.current = shownQuery;

    const resultsTop = resultsRef.current?.getBoundingClientRect().top ?? 0;
    const barBottom = barRef.current?.getBoundingClientRect().bottom ?? 0;

    if (resultsTop < barBottom) {
      window.scrollBy(0, resultsTop - barBottom);
    }
  }, [shownQuery, barRef, resultsRef]);

  return {
    query,
    setQuery,
    saveQuery,
    shownQuery,
    barRef,
    resultsRef,
    moveToResults,
    handleListKeyDown,
  };
}

type ListSearch = ReturnType<typeof useListSearch>;

export { useListSearch };
export type { ListSearch };
