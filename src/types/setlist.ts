import type { KeyShift } from "@/lib/chords/chord";
import type { ChartPageChords, ChartReadingSummary } from "./chart-reading";
import { SectionOrder, SetlistSong, SongFile } from "./song";

export interface Setlist {
  id: string;
  name: string;
  description?: string;
  date: string;
  location?: string;
  createdAt: string;
  updatedAt: string;
  songs: SetlistSong[];
}

export interface SetlistFormData {
  name: string;
  description?: string;
  date: string;
  location?: string;
}

export interface SetlistSongsUpdateData {
  songs: Array<{
    id: string;
    songId: string;
    order: number;
    key?: string;
    notes?: string;
    sectionOrder?: SectionOrder;
  }>;
}

export interface FileWithUrl {
  id: string;
  name: string;
  type: string;
  url: string;
  size: number;
  created_at: string;
  song_id: string;
  path: string;
  songTitle?: string;
  songArtist?: string;
  /** The key the chart was asked for in. */
  keyInfo?: string;
  /** The key the chart is written in. */
  musicalKey?: string;
  reading?: ChartReadingSummary;
  /** How far the chart's chords are moved; missing when it is shown as uploaded. */
  shift?: KeyShift;
  isWrongKey?: boolean;
  chordPages?: ChartPageChords[];
  /** Its chords are being found right now. */
  isReadingChords?: boolean;
  /** Every chart shown for this song in the asked key, this one included. */
  charts?: SongFile[];
  /** The charts to read before this song can be shown in the asked key. */
  unreadCharts?: SongFile[];
  /** The charts worth reading before this person picks another key. */
  chartsToReadAhead?: SongFile[];
  /** The keys the song has a chart in. */
  uploadedKeys?: string[];
  /** The chart should be in another key, but its chords are not here yet. */
  isLoadingChords?: boolean;
  /** The chart should be in another key, but fetching its chords went wrong. */
  hasLoadFailed?: boolean;
  notes?: string;
  sectionOrder?: SectionOrder;
}

export interface EditableSetlistSong extends Omit<SetlistSong, "song"> {
  isEditing?: boolean;
  tempKey?: string;
  tempBpm?: number;
  tempNotes?: string;
  songTitle?: string;
  songArtist?: string;
  song?: {
    title: string;
    artist: string;
    [key: string]: unknown;
  };
}

export interface SlideItem extends FileWithUrl {
  key: string;
  type: "image" | "pdf";
  pageNumber?: number;
  songTitle?: string;
  song_id: string;
  notes?: string;
  sectionOrder?: SectionOrder;
}
