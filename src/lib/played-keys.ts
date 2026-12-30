import type { Song } from "@/types";

interface PlayedKey {
  key: string;
  /** The last time the song was played in this key. */
  playedAt: string;
}

/** Lists the keys a song was played in, the latest first; a setlist still to come was not played yet. */
function listPlayedKeys(song: Pick<Song, "keyHistory">, now: Date = new Date()): PlayedKey[] {
  const latestByKey = new Map<string, string>();

  (song.keyHistory ?? [])
    .filter(({ key, playedAt }) => key && new Date(playedAt) <= now)
    .sort((first, second) => Date.parse(second.playedAt) - Date.parse(first.playedAt))
    .forEach(({ key, playedAt }) => {
      if (!latestByKey.has(key)) {
        latestByKey.set(key, playedAt);
      }
    });

  return [...latestByKey].map(([key, playedAt]) => ({ key, playedAt }));
}

export { listPlayedKeys };
export type { PlayedKey };
