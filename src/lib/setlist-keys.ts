import { describeKeyChange } from "@/lib/chords/chart-copy";

type OwnKey = { key: string; teamKey: string };
/** What this device remembers about one setlist, by song id: the team keys already seen and the person's own keys. */
type SetlistKeyMemory = { seen: Record<string, string>; own: Record<string, OwnKey> };
type TeamKeys = Record<string, string>;

const STORAGE_PREFIX = "setlist-keys:";
const EMPTY_MEMORY: SetlistKeyMemory = { seen: {}, own: {} };

/** Reads what this device remembers about a setlist; Safari throws on storage access in some private modes, which reads as nothing. */
function readSetlistKeys(setlistId: string): SetlistKeyMemory {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_PREFIX + setlistId) ?? "{}");

    return { seen: stored?.seen ?? {}, own: stored?.own ?? {} };
  } catch {
    return EMPTY_MEMORY;
  }
}

/** Remembers a setlist's keys on this device, or does nothing where storage is unavailable. */
function saveSetlistKeys(setlistId: string, memory: SetlistKeyMemory): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + setlistId, JSON.stringify(memory));
  } catch {
    // The keys just last until the page closes.
  }
}

/** Notes the team key of every song seen for the first time, so only a later change counts as one. */
function noteFirstKeys(memory: SetlistKeyMemory, teamKeys: TeamKeys): SetlistKeyMemory {
  const added = Object.entries(teamKeys).filter(([songId, key]) => key && !memory.seen[songId]);

  return added.length === 0
    ? memory
    : { ...memory, seen: { ...memory.seen, ...Object.fromEntries(added) } };
}

/** Returns the person's own key for a song, or undefined once the team's key has changed since they picked it. */
function getOwnKey(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): string | undefined {
  const own = memory.own[songId];

  return own && own.teamKey === teamKey ? own.key : undefined;
}

/** Drops the person's own key for a song. */
function withoutOwnKey(own: SetlistKeyMemory["own"], songId: string): SetlistKeyMemory["own"] {
  return Object.fromEntries(Object.entries(own).filter(([ownSongId]) => ownSongId !== songId));
}

/** Words the notice for a song whose team key changed since this device last showed its chart. */
function describeChange(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): string | undefined {
  const seenKey = memory.seen[songId];
  const change = seenKey && teamKey ? describeKeyChange(seenKey, teamKey) : undefined;

  return change && memory.own[songId] ? `${change}. Your own key was cleared` : change;
}

/** Forgets the notice for a song, because its chart is open in the team's current key. */
function markSeen(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): SetlistKeyMemory {
  if (!teamKey || memory.seen[songId] === teamKey) {
    return memory;
  }

  return {
    seen: { ...memory.seen, [songId]: teamKey },
    own: getOwnKey(memory, songId, teamKey) ? memory.own : withoutOwnKey(memory.own, songId),
  };
}

/** Sets the person's own key for a song; leaving it out, or picking the team's key, goes back to the team. */
function setOwnKey(
  memory: SetlistKeyMemory,
  songId: string,
  { key, teamKey }: { key?: string; teamKey: string },
): SetlistKeyMemory {
  const own = withoutOwnKey(memory.own, songId);

  return {
    ...memory,
    own: key && key !== teamKey ? { ...own, [songId]: { key, teamKey } } : own,
  };
}

export {
  describeChange,
  getOwnKey,
  markSeen,
  noteFirstKeys,
  readSetlistKeys,
  saveSetlistKeys,
  setOwnKey,
};
export type { SetlistKeyMemory, TeamKeys };
