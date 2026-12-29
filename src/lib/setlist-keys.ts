import { startOfDay } from "date-fns";
import { describeKeyChange } from "@/lib/chords/chart-notice";
import { getCapoFret, isOpenShape, isSameKey, listCapoShapes } from "@/lib/chords/chord";
import type { KeyAuthor, Setlist } from "@/types";

/** `key` names the shapes someone plays with a capo; it is the same as `teamKey` for someone who chose to play without one. */
type OwnKey = {
  key: string;
  teamKey: string;
  /** Missing on keys picked before this was kept. */
  pickedAt?: string;
};
/** What this device remembers about one setlist, by song id: the team keys already seen and the person's own keys. */
type SetlistKeyMemory = { seen: Record<string, string>; own: Record<string, OwnKey> };
type TeamKeys = Record<string, string>;
/** What someone can do about their capo once the team's key changed under it. */
type DroppedCapo = {
  /** Where it was. */
  oldFret: number;
  /** Where the capo can go now; missing when the team's key is easy to play without one. */
  fret?: number;
  /** The key of the shapes that gives, or without a capo the shapes they played before. */
  shapeKey: string;
};

/** What a song's row says about the last change of the team's key. */
type KeyChangeLine = {
  text: string;
  /** The key from before, which one tap gives back to everyone. */
  undoKey?: string;
  /** Someone else made it, and this person has seen the song's chart since. */
  isOld: boolean;
};

const STORAGE_PREFIX = "setlist-keys:";
const EMPTY_MEMORY: SetlistKeyMemory = { seen: {}, own: {} };
// Few guitarists go higher unless they looked for it themselves.
const HIGHEST_SUGGESTED_FRET = 5;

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

/** Returns the key of the shapes a person plays with their capo, or undefined without one and once the team's key has changed since they picked it. */
function getOwnKey(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): string | undefined {
  const own = memory.own[songId];

  // The leader may write the same key another way, Gb for F#, which takes nothing away from anyone.
  return own &&
    teamKey &&
    isSameTeamKey(own.teamKey, teamKey) &&
    getCapoFret(teamKey, own.key)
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

/** Words the notice for a song whose team key changed since this device last showed its chart. */
function describeChange(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
  author?: KeyAuthor,
): string | undefined {
  const seenKey = memory.seen[songId];

  return seenKey && teamKey ? describeKeyChange(seenKey, teamKey, author) : undefined;
}

/** Finds what someone does with the capo they lost to the team's new key and have not heard about yet: the same shapes low on the neck, else none where that is easy, else the lowest open shapes. */
function getDroppedCapo(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): DroppedCapo | undefined {
  const own = memory.own[songId];
  const oldFret = own && getCapoFret(own.teamKey, own.key);

  if (
    !oldFret ||
    !teamKey ||
    memory.seen[songId] === teamKey ||
    isSameKey(own.teamKey, teamKey)
  ) {
    return undefined;
  }

  const fret = getCapoFret(teamKey, own.key);

  if (fret && fret <= HIGHEST_SUGGESTED_FRET) {
    return { oldFret, fret, shapeKey: own.key };
  }

  if (isOpenShape(teamKey)) {
    return { oldFret, shapeKey: own.key };
  }

  const [lowest] = listCapoShapes(teamKey);

  return lowest && { oldFret, fret: lowest.fret, shapeKey: lowest.key };
}

/** Forgets the notice for a song, because its chart is open in the team's current key. The own key it cost stays, so it is back when the team's old key is. */
function markSeen(
  memory: SetlistKeyMemory,
  songId: string,
  teamKey: string | undefined,
): SetlistKeyMemory {
  if (!teamKey || memory.seen[songId] === teamKey) {
    return memory;
  }

  return { ...memory, seen: { ...memory.seen, [songId]: teamKey } };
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

/** Tells whether a setlist is over, so nothing about it needs anyone anymore. */
function isPast({ date }: Pick<Setlist, "date">, now = new Date()): boolean {
  return new Date(date) < startOfDay(now);
}

/** Lists the last change of each song's key in a coming setlist, by song id. Only whoever made it gets the way back, or anyone could take the leader's key from the team with one tap. */
function listKeyChanges(
  setlist: Setlist | undefined,
  changeNotices: ReadonlyMap<string, string>,
): Map<string, KeyChangeLine> {
  if (!setlist || isPast(setlist)) {
    return new Map();
  }

  return new Map(
    setlist.songs.flatMap(({ songId, key = "", keyAuthor }) => {
      const oldKey = keyAuthor?.previousKey;
      const change = oldKey && key ? describeKeyChange(oldKey, key, keyAuthor) : undefined;
      const isOwn = Boolean(change && keyAuthor?.isYou);
      const news = changeNotices.get(songId);
      const text = change ?? news;
      const isOld = !isOwn && !news;

      return text
        ? [[songId, { text, isOld, undoKey: isOwn ? oldKey : undefined }] as const]
        : [];
    }),
  );
}

export {
  describeChange,
  getDroppedCapo,
  getOwnKey,
  hasChosenKey,
  isPast,
  listKeyChanges,
  markSeen,
  noteFirstKeys,
  readSetlistKeys,
  saveSetlistKeys,
  setOwnKey,
};
export type { DroppedCapo, KeyChangeLine, SetlistKeyMemory, TeamKeys };
