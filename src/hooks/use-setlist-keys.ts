import { useCallback, useEffect, useMemo, useState } from "react";
import {
  describeChange,
  getDroppedKey,
  getOwnKey,
  hasChosenKey,
  markSeen,
  noteFirstKeys,
  readSetlistKeys,
  saveSetlistKeys,
  setOwnKey,
} from "@/lib/setlist-keys";
import type { SetlistKeyMemory, TeamKeys } from "@/lib/setlist-keys";
import { isSameKey } from "@/lib/chords/chord";
import { readOwnSongKeys, saveOwnSongKey } from "@/lib/own-song-keys";
import type { Setlist } from "@/types";

/** Tracks, on this device only, the own key a person views each song of a setlist in and which team key changes they have not seen yet. */
function useSetlistKeys(setlist: Setlist | undefined) {
  const setlistId = setlist?.id;
  const [stored, setStored] = useState<{ setlistId?: string; memory: SetlistKeyMemory }>(() => ({
    setlistId,
    memory: readSetlistKeys(setlistId ?? ""),
  }));
  const [ownSongKeys, setOwnSongKeys] = useState(readOwnSongKeys);
  const memory = stored.memory;
  const teamKeys = useMemo<TeamKeys>(
    () => Object.fromEntries((setlist?.songs ?? []).map(({ songId, key }) => [songId, key ?? ""])),
    [setlist?.songs],
  );

  if (stored.setlistId !== setlistId) {
    setStored({ setlistId, memory: readSetlistKeys(setlistId ?? "") });
  }

  const change = useCallback(
    (update: (memory: SetlistKeyMemory) => SetlistKeyMemory) => {
      if (!setlistId) {
        return;
      }

      const saved = readSetlistKeys(setlistId);
      const next = update(saved);

      if (next !== saved) {
        saveSetlistKeys(setlistId, next);
        setStored({ setlistId, memory: next });
      }
    },
    [setlistId],
  );

  useEffect(() => {
    change((saved) => noteFirstKeys(saved, teamKeys));
  }, [change, teamKeys]);

  const getViewedKey = useCallback(
    (songId: string) => getOwnKey(memory, songId, teamKeys[songId]) ?? teamKeys[songId] ?? "",
    [memory, teamKeys],
  );

  const getPickedAt = useCallback((songId: string) => memory.own[songId]?.pickedAt, [memory]);

  const pickOwnKey = useCallback(
    (songId: string, key: string | undefined) => {
      change((saved) =>
        setOwnKey(saved, songId, {
          key,
          teamKey: teamKeys[songId] ?? "",
          pickedAt: new Date().toISOString(),
        }),
      );

      // Staying with the team this time says nothing about the next setlist.
      if (key && !isSameKey(key, teamKeys[songId] ?? "")) {
        setOwnSongKeys(saveOwnSongKey(songId, key));
      }
    },
    [change, teamKeys],
  );

  const lastOwnKeys = useMemo(
    () =>
      Object.fromEntries(
        Object.entries(ownSongKeys).filter(
          ([songId]) => !hasChosenKey(memory, songId, teamKeys[songId]),
        ),
      ),
    [ownSongKeys, memory, teamKeys],
  );

  const markKeySeen = useCallback(
    (songId: string, key = teamKeys[songId]) => change((saved) => markSeen(saved, songId, key)),
    [change, teamKeys],
  );

  const changeNotices = useMemo(
    () =>
      new Map(
        Object.entries(teamKeys).flatMap(([songId, key]) => {
          const notice = describeChange(memory, songId, key);

          return notice ? [[songId, notice] as const] : [];
        }),
      ),
    [memory, teamKeys],
  );

  const droppedKeys = useMemo(
    () =>
      new Map(
        Object.entries(teamKeys).flatMap(([songId, key]) => {
          const dropped = getDroppedKey(memory, songId, key);

          return dropped ? [[songId, dropped] as const] : [];
        }),
      ),
    [memory, teamKeys],
  );

  return {
    teamKeys,
    droppedKeys,
    lastOwnKeys,
    getViewedKey,
    getPickedAt,
    pickOwnKey,
    markKeySeen,
    changeNotices,
  };
}

export { useSetlistKeys };
