import { useCallback, useEffect, useMemo, useState } from "react";
import { getSongNotes, readSeenNotes, saveSeenNotes, signNotes } from "@/lib/song-notes";
import type { SeenNotes } from "@/lib/song-notes";
import type { Setlist } from "@/types";

const NO_SEEN_NOTES: SeenNotes = {};

/** Tracks, on this device only, which songs of a setlist have notes that changed since the person last read them. */
function useNewNotes(setlist: Setlist | undefined) {
  const setlistId = setlist?.id;
  const [stored, setStored] = useState<{ setlistId?: string; seen: SeenNotes }>({
    seen: NO_SEEN_NOTES,
  });
  const current = useMemo<SeenNotes>(
    () =>
      Object.fromEntries(
        (setlist?.songs ?? []).map((song) => [song.id, signNotes(getSongNotes(song))]),
      ),
    [setlist?.songs],
  );

  const change = useCallback(
    (update: (seen: SeenNotes) => SeenNotes) => {
      if (!setlistId) {
        return;
      }

      const before = readSeenNotes(setlistId);
      const seen = update(before);

      if (JSON.stringify(seen) !== JSON.stringify(before)) {
        saveSeenNotes(setlistId, seen);
      }

      setStored((last) =>
        last.setlistId === setlistId && JSON.stringify(last.seen) === JSON.stringify(seen)
          ? last
          : { setlistId, seen },
      );
    },
    [setlistId],
  );

  // The first notes someone sees are no change, so only later ones count as new.
  useEffect(() => change((seen) => ({ ...current, ...seen })), [change, current]);

  const newNotesIds = useMemo(
    () =>
      new Set(
        Object.entries(current).flatMap(([id, signature]) =>
          stored.setlistId === setlistId &&
          signature &&
          stored.seen[id] !== undefined &&
          stored.seen[id] !== signature
            ? [id]
            : [],
        ),
      ),
    [current, setlistId, stored],
  );

  const markNotesSeen = useCallback(
    (id: string, signature = current[id]) =>
      change((seen) =>
        signature === undefined || seen[id] === signature ? seen : { ...seen, [id]: signature },
      ),
    [change, current],
  );

  return { newNotesIds, markNotesSeen };
}

export { useNewNotes };
