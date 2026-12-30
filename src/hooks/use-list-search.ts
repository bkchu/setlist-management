import { useDeferredValue, useEffect, useRef } from "react";
import type { KeyboardEvent } from "react";
import { useListQuery } from "@/hooks/use-list-query";

/** Runs the search of a page that lists things: the query, the scroll position and moving between rows marked `data-row-link`. */
function useListSearch() {
  const { query, setQuery, saveQuery } = useListQuery();
  const shownQuery = useDeferredValue(query).trim();
  const barRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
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
  }, [shownQuery]);

  const moveToResults = () => {
    resultsRef.current?.querySelector<HTMLElement>("[data-row-link]")?.focus();
  };

  const handleListKeyDown = (eventArgs: KeyboardEvent<HTMLElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[eventArgs.key];
    const links = [
      ...eventArgs.currentTarget.querySelectorAll<HTMLElement>("[data-row-link]"),
    ];
    const focusedIndex = links.findIndex((link) => link === eventArgs.target);

    if (!step || focusedIndex === -1) {
      return;
    }

    eventArgs.preventDefault();

    if (focusedIndex + step < 0) {
      barRef.current?.querySelector("input")?.focus();
    } else {
      links[focusedIndex + step]?.focus();
    }
  };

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
