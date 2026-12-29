import { describeKeyChange } from "@/lib/chords/chart-notice";
import { isSameKey } from "@/lib/chords/chord";

/** `key` is the same as `teamKey` for someone who chose to stay in the team's key. */
type OwnKey = {
  key: string;
  teamKey: string;
  /** Missing on keys picked before this was kept. */
  pickedAt?: string;
};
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

/** Tells whether two team keys are the same one; a song may have none, and that is the same as none. */
function isSameTeamKey(first: string, second: string | undefined): boolean {
  return first === (second ?? "") || isSameKey(first, second ?? "");
}

/** Returns the person's own key for a song, which may be the team's under another name, or undefined once the team's key has changed since they picked it. */
function getOwnKey(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): string | undefined {
  const own = memory.own[songId];

  // The leader may write the same key another way, Gb for F#, which takes nothing away from anyone.
  return own &&
    isSameTeamKey(own.teamKey, teamKey) &&
    own.key !== own.teamKey &&
    own.key !== teamKey
    ? own.key
    : undefined;
}

/** Tells whether someone already chose a key for a song in this setlist, their own or the team's. */
function hasChosenKey(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): boolean {
  const own = memory.own[songId];

  return Boolean(own && isSameTeamKey(own.teamKey, teamKey));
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

  return seenKey && teamKey ? describeKeyChange(seenKey, teamKey) : undefined;
}

/** Returns the own key a person loses because the team's key changed, so they can be offered it back. */
function getDroppedKey(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): string | undefined {
  const own = memory.own[songId];

  return own &&
    teamKey &&
    !isSameKey(own.teamKey, teamKey) &&
    !isSameKey(own.key, own.teamKey) &&
    !isSameKey(own.key, teamKey)
    ? own.key
    : undefined;
}

/** Forgets the notice for a song and the own key it cost, because its chart is open in the team's current key. */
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
    own: hasChosenKey(memory, songId, teamKey) ? memory.own : withoutOwnKey(memory.own, songId),
  };
}

/** Sets the person's own key for a song; leaving it out, or picking the team's key, stays with the team in this setlist. Either way they have answered for the team's current key. */
function setOwnKey(
  memory: SetlistKeyMemory,
  songId: string,
  { key, teamKey, pickedAt }: { key?: string; teamKey: string; pickedAt?: string },
): SetlistKeyMemory {
  return {
    seen: teamKey ? { ...memory.seen, [songId]: teamKey } : memory.seen,
    own: { ...memory.own, [songId]: { key: key || teamKey, teamKey, pickedAt } },
  };
}

export {
  describeChange,
  getDroppedKey,
  getOwnKey,
  hasChosenKey,
  markSeen,
  noteFirstKeys,
  readSetlistKeys,
  saveSetlistKeys,
  setOwnKey,
};
export type { SetlistKeyMemory, TeamKeys };
