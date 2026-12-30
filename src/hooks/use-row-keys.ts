import { useCallback, useRef } from "react";
import type { KeyboardEvent } from "react";

/** Moves between a search field and the rows marked `data-row-link` under it with the arrow keys. */
function useRowKeys() {
  const barRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);

  const moveToResults = useCallback(() => {
    resultsRef.current?.querySelector<HTMLElement>("[data-row-link]")?.focus();
  }, []);

  const handleListKeyDown = useCallback((eventArgs: KeyboardEvent<HTMLElement>) => {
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
  }, []);

  return { barRef, resultsRef, moveToResults, handleListKeyDown };
}

export { useRowKeys };
