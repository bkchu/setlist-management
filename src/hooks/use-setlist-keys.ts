import { useCallback, useEffect, useMemo, useState } from "react";
import {
  describeChange,
  getDroppedCapo,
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
  /** The team keys this person just took back, by song id, which are no news to them. */
  const [undone, setUndone] = useState<Record<string, { from: string; to: string }>>({});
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
    (songId: string) => change((saved) => markSeen(saved, songId, teamKeys[songId])),
    [change, teamKeys],
  );

  /** Spares the person who changed the team's key the news of it, unless it costs them their own capo. */
  const markKeyChanged = useCallback(
    (songId: string, key: string) =>
      change((saved) =>
        getDroppedCapo(saved, songId, key) ? saved : markSeen(saved, songId, key),
      ),
    [change],
  );

  /** Spares the person who takes a change of the team's key back the news of that; call it before the key is saved, or the open chart gets there first. */
  const markKeyUndone = useCallback(
    (songId: string, key: string) =>
      setUndone((earlier) => ({ ...earlier, [songId]: { from: teamKeys[songId] ?? "", to: key } })),
    [teamKeys],
  );

  const changeNotices = useMemo(
    () =>
      new Map(
        (setlist?.songs ?? []).flatMap(({ songId, key, keyAuthor }) => {
          const notice = describeChange(memory, songId, key, keyAuthor);
          const isUndone =
            undone[songId]?.from === memory.seen[songId] && undone[songId]?.to === key;

          return notice && !isUndone ? [[songId, notice] as const] : [];
        }),
      ),
    [memory, setlist?.songs, undone],
  );

  const droppedCapos = useMemo(
    () =>
      new Map(
        Object.entries(teamKeys).flatMap(([songId, key]) => {
          const dropped = getDroppedCapo(memory, songId, key);

          return dropped ? [[songId, dropped] as const] : [];
        }),
      ),
    [memory, teamKeys],
  );

  return {
    teamKeys,
    droppedCapos,
    lastOwnKeys,
    getViewedKey,
    getPickedAt,
    pickOwnKey,
    markKeySeen,
    markKeyChanged,
    markKeyUndone,
    changeNotices,
  };
}

export { useSetlistKeys };
