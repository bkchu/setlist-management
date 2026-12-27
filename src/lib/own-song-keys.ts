const STORAGE_KEY = "own-song-keys";

/** Reads the own key this person last played each song in, by song id; Safari throws on storage access in some private modes, which reads as nothing. */
function readOwnSongKeys(): Record<string, string> {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/** Remembers the own key for a song on this device, and returns all that are remembered now. */
function saveOwnSongKey(songId: string, key: string): Record<string, string> {
  const next = { ...readOwnSongKeys(), [songId]: key };

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The key just lasts until the page closes.
  }

  return next;
}

export { readOwnSongKeys, saveOwnSongKey };
