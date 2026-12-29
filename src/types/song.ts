import type { ChartReadingSummary } from "./chart-reading";

export interface SongFile {
  id: string;
  name: string;
  path: string;
  type: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  /** The key the chart is written in, filled in by `listCharts`; missing until it is read or someone says. */
  musicalKey?: string;
  /** What Claude made of the chart; missing when it was never read. */
  reading?: ChartReadingSummary;
}

// A type alias, not an interface: only an alias is assignable to the keyed record the server functions accept.
export type KeyedSongFiles = {
  G?: SongFile[];
  Gb?: SongFile[];
  "F#"?: SongFile[];
  F?: SongFile[];
  E?: SongFile[];
  Eb?: SongFile[];
  D?: SongFile[];
  Db?: SongFile[];
  "C#"?: SongFile[];
  C?: SongFile[];
  B?: SongFile[];
  Bb?: SongFile[];
  A?: SongFile[];
  Ab?: SongFile[];
};

export const AVAILABLE_KEYS = [
  "G",
  "Gb",
  "F#",
  "F",
  "E",
  "Eb",
  "D",
  "Db",
  "C#",
  "C",
  "B",
  "Bb",
  "A",
  "Ab",
] as const;

export type MusicalKey = (typeof AVAILABLE_KEYS)[number];

export type SectionType =
  | "intro"
  | "verse"
  | "prechorus"
  | "chorus"
  | "bridge"
  | "outro"
  | "instrumental"
  | "interlude"
  | "tag";

export interface SongSection {
  id: string;
  type: SectionType;
  label?: string;
  repeat?: number;
  displayLabel?: string;
}

export type SectionOrder = SongSection[];

function createSectionId(): string {
  // crypto.randomUUID only exists in secure contexts (HTTPS or localhost).
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }

  return Math.random().toString(36).slice(2);
}

/**
 * Legacy persisted section orders may have non-unique or missing ids
 * (e.g. id === "verse" repeated). React keys and dnd-kit sortable ids
 * must be unique, so assign a fresh id to any section whose id is
 * missing or already seen. Returns a new array; safe to call once when
 * seeding editable state.
 */
export function normalizeSectionOrder(
  order: SectionOrder | undefined | null
): SectionOrder {
  if (!order || order.length === 0) {
    return [];
  }

  const seen = new Set<string>();

  return order.map((section) => {
    const hasUniqueId =
      typeof section.id === "string" &&
      section.id.length > 0 &&
      !seen.has(section.id);

    if (hasUniqueId) {
      seen.add(section.id);
      return section;
    }

    const freshId = createSectionId();
    seen.add(freshId);
    return { ...section, id: freshId };
  });
}

export interface Song {
  id: string;
  title: string;
  artist: string;
  notes?: string;
  key?: string;
  bpm?: number;
  timeSignature?: string;
  duration?: number;
  genre?: string;
  year?: number;
  default_key?: string;
  createdAt: string;
  updatedAt: string;
  files?: SongFile[]; // Keep for backward compatibility during migration
  keyedFiles?: KeyedSongFiles; // New key-specific files structure
  defaultSectionOrder?: SectionOrder;
  /** Shows in every setlist that has none of its own. */
  video?: SongVideo;
  keyHistory?: Array<{
    id: string;
    key: string;
    setlistId: string;
    playedAt: string;
    setlistName: string;
  }>;
}

/** Who picked the team's key of a song in a setlist, and when; the name is missing once that person's account is gone. */
export interface KeyAuthor {
  name?: string;
  isYou: boolean;
  setAt: string;
  /** What the key was until then; missing on a song's first key. */
  previousKey?: string;
}

/** A YouTube video of a song, which may start partway through a longer one. */
export interface SongVideo {
  youtubeId: string;
  startSeconds: number;
}

/** Another video for a song, or `null` to take it away; `replaces` names the video the sender saw, so nobody overwrites one they never knew of. */
export type SongVideoChange = { video: SongVideo | null; replaces: SongVideo | null };

/** What to do with a song's video from inside a setlist: change it every time, or only here, where `null` means none and `"song"` goes back to the song's own. */
export type SetlistVideoChange = {
  /** What the sender saw the setlist itself do, so nobody overwrites a video given to it meanwhile; a song that is being added has nothing to compare. */
  replacesHere?: SongVideo | null | "song";
} & (
  | ({
      scope: "song";
      /** What the setlist itself gets, for an undo; it follows the song when missing. */
      ownVideo?: SongVideo | null;
    } & SongVideoChange)
  | { scope: "setlist"; video: SongVideo | null | "song" }
);

export interface SetlistSong
  extends Omit<Song, "id" | "createdAt" | "updatedAt"> {
  id: string;
  songId: string;
  order: number;
  /** Missing on keys picked before this was kept. */
  keyAuthor?: KeyAuthor;
  notes?: string;
  sectionOrder?: SectionOrder;
  /** The video the team sees here, which is the song's unless the setlist has its own. */
  video?: SongVideo;
  /** The setlist's own video, `null` for none here, or missing when it follows the song. */
  ownVideo?: SongVideo | null;
  song: Pick<
    Song,
    | "id"
    | "title"
    | "artist"
    | "files"
    | "keyedFiles"
    | "defaultSectionOrder"
    | "video"
  >;
}

// Helper function to get files for a specific key with NO fallback
export function getFilesForKey(song: Song, key?: string): SongFile[] {
  if (!song.keyedFiles) {
    // Fallback to old files structure during migration
    return song.files || [];
  }

  if (key && song.keyedFiles[key as MusicalKey]) {
    return song.keyedFiles[key as MusicalKey] || [];
  }

  return [];
}

// Helper function to get all files for a song, organized by key
export function getAllKeyedFiles(song: Song): KeyedSongFiles {
  if (!song.keyedFiles) {
    // Fallback to old files structure during migration
    return {};
  }
  return song.keyedFiles;
}

// Helper function to check if a song has files for a specific key
export function hasFilesForKey(song: Song, key: string): boolean {
  const files = getFilesForKey(song, key);
  return files.length > 0;
}
