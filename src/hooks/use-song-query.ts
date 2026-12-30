import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { toSearchString } from "@/lib/search-params";

/** Safari refuses more than 100 history changes in a short time, so typing can't write the address on every key. */
const SAVE_DELAY_MS = 250;

/** Keeps the song search in the page address, so going back from a song brings the results back. */
function useSongQuery() {
  const navigate = useNavigate();
  const savedQuery = useSearch({
    strict: false,
    select: (search) => toSearchString(search.q) ?? "",
  });
  const [query, setQuery] = useState(savedQuery);
  const lastSavedRef = useRef(savedQuery);

  useEffect(() => {
    if (savedQuery !== lastSavedRef.current) {
      lastSavedRef.current = savedQuery;
      setQuery(savedQuery);
    }
  }, [savedQuery]);

  const saveQuery = useCallback(
    (nextQuery: string) => {
      if (nextQuery === lastSavedRef.current) {
        return;
      }

      lastSavedRef.current = nextQuery;
      navigate({
        to: ".",
        search: nextQuery ? { q: nextQuery } : {},
        replace: true,
        resetScroll: false,
      });
    },
    [navigate]
  );

  useEffect(() => {
    const timer = window.setTimeout(() => saveQuery(query), SAVE_DELAY_MS);

    return () => window.clearTimeout(timer);
  }, [query, saveQuery]);

  return { query, setQuery, saveQuery };
}

export { useSongQuery };
