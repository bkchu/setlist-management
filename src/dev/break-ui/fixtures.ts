import { AVAILABLE_KEYS } from "@/types";
import type { KeyedSongFiles, SectionOrder, Setlist, SetlistSong, Song, SongFile } from "@/types";

const DATA_MODES = ["demo", "worst", "empty", "one", "huge"] as const;

type DataMode = (typeof DATA_MODES)[number];

const LONG_TITLE =
  "Great Is Thy Faithfulness / 'Tis So Sweet to Trust in Jesus (Medley) [Live at Red Rocks Amphitheatre, Acoustic Version]";
const LONG_ARTIST =
  "Hillsong Worship, Brooke Ligertwood, Elevation Worship, Maverick City Music & Chandler Moore";
const LONG_NOTES = [
  "Start with pads only, no click. Aleksandra leads verse 1 alone, band enters softly on the downbeat of chorus 1.",
  "Key change from D to E going into the last chorus. Guitar 2 capo 2 until then, then remove.",
  "Reference recording: https://example.com/workspaces/worship/recordings/2026-easter-sunrise/great-is-thy-faithfulness-medley-rehearsal-take-07?t=184&track=click-and-cues",
  "If the baptisms run long, cut bridge 2 and go straight to the tag. Watch Konstantin for the cue.",
  "주 하나님 지으신 모든 세계 for the Korean congregation on the repeat. Seán O'Brien-Ó Súilleabháin sings harmony.",
].join("\n\n");
const FILE_NAMES = [
  "Great Is Thy Faithfulness - Chord Chart (Capo 2) - FINAL v3 (revised for Easter) [approved by Pastor Dan].pdf",
  "IMG_20250914_183022_HDR_portrait_edited_edited.HEIC",
  "a.png",
  "lead-sheet_with_no_spaces_anywhere_in_the_whole_file_name_nashville-numbers_v12-FINAL-final.pdf",
  "주 하나님 지으신 모든 세계 - 코드 악보.pdf",
  "chart.pdf",
  "Great Is Thy Faithfulness - Chord Chart (Capo 2) - FINAL v2 (revised for Easter) [approved by Pastor Dan].pdf",
  "Rhythm chart.docx",
  "scan0001.jpeg",
];
const SETLIST_NAMES = [
  "Easter Sunday Sunrise Service & Baptisms, Combined English / 한국어 / Español Congregations",
  "Sunday AM",
  "Youth_Retreat_2025-Friday-Night-Session-2(copy)(copy)",
  "9/14",
];
const SECTION_PRESETS: Array<Pick<SectionOrder[number], "type" | "label">> = [
  { type: "intro", label: "Intro" },
  { type: "verse", label: "Verse 1" },
  { type: "prechorus", label: "Pre-chorus" },
  { type: "chorus", label: "Chorus" },
  { type: "verse", label: "Verse 2" },
  { type: "instrumental", label: "Instrumental" },
  { type: "bridge", label: "Bridge" },
  { type: "tag", label: "Tag" },
];
const ROW_OVERRIDES: Array<{ title: string; artist: string; key?: string; notes?: string; keepCharts: boolean }> = [
  { title: LONG_TITLE, artist: LONG_ARTIST, keepCharts: true },
  { title: "If", artist: "", key: "", keepCharts: true },
  { title: "Hosanna(PraiseIsRising)/Hallelujah_Medley_v2-FINAL_FromPlanningCenterExport", artist: "Paul Baloche", key: "F#", keepCharts: false },
  { title: "Way Maker", artist: "Sinach", notes: LONG_NOTES, keepCharts: true },
  { title: "주 하나님 지으신 모든 세계 (How Great Thou Art)", artist: "Carl Boberg / 스튜어트 하인", keepCharts: true },
  { title: "<b>Holy</b> & Anointed One", artist: "John Barnett", notes: "Capo 2", keepCharts: true },
  { title: "O", artist: LONG_ARTIST, key: "Bb", notes: "Line one\nLine two", keepCharts: false },
];

/** Reads the dev data mode from the `?data=` query parameter. */
function readDataMode(): DataMode {
  if (typeof window === "undefined") {
    return "demo";
  }

  const requested = new URLSearchParams(window.location.search).get("data");

  return DATA_MODES.find((mode) => mode === requested) ?? "demo";
}

/** Builds chart files, reusing real stored paths first so previews still load. */
function buildFiles(realFiles: SongFile[], count: number, keyLabel: string): SongFile[] {
  return Array.from({ length: count }, (_unused, index) => {
    const realFile = realFiles[index];
    const name = FILE_NAMES[index % FILE_NAMES.length];

    return {
      id: realFile?.id ?? `fixture-file-${keyLabel}-${index}`,
      name,
      path: realFile?.path ?? `fixture/${keyLabel}/${index}/${name}`,
      type: realFile?.type ?? "application/pdf",
      size: realFile?.size ?? 48_213,
      createdAt: realFile?.createdAt ?? "2026-03-29T14:00:00.000Z",
      updatedAt: realFile?.updatedAt ?? "2026-03-29T14:00:00.000Z",
    };
  });
}

/** Builds weekly key history going back from early December 2026. */
function buildKeyHistory(count: number): NonNullable<Song["keyHistory"]> {
  const newest = Date.parse("2026-12-06T16:00:00.000Z");

  return Array.from({ length: count }, (_unused, index) => ({
    id: `fixture-history-${index}`,
    key: AVAILABLE_KEYS[(index * 5) % AVAILABLE_KEYS.length],
    setlistId: `fixture-setlist-${index}`,
    playedAt: new Date(newest - index * 7 * 24 * 60 * 60 * 1000).toISOString(),
    setlistName: SETLIST_NAMES[index % SETLIST_NAMES.length],
  }));
}

/** Builds a section order of the given length from the editor's own presets. */
function buildSections(count: number): SectionOrder {
  return Array.from({ length: count }, (_unused, index) => ({
    id: `fixture-section-${index}`,
    ...SECTION_PRESETS[index % SECTION_PRESETS.length],
    repeat: (index % 3) + 1,
  }));
}

/** Collects every real chart file on a song, whatever key it sits under. */
function collectRealFiles(keyedFiles: KeyedSongFiles | undefined): SongFile[] {
  return Object.values(keyedFiles ?? {}).flatMap((files) => files ?? []);
}

/** Swaps a loaded song for the fixture the dev data mode asks for. */
function applySongFixture(song: Song, mode: DataMode = readDataMode()): Song {
  const realFiles = collectRealFiles(song.keyedFiles);

  if (mode === "empty") {
    return { ...song, title: "If", artist: "", notes: undefined, keyHistory: [], keyedFiles: {}, files: [], defaultSectionOrder: [] };
  }

  if (mode === "one") {
    return {
      ...song,
      title: "O",
      artist: "Jo",
      notes: "Capo 2",
      keyHistory: buildKeyHistory(1),
      keyedFiles: { G: buildFiles(realFiles, 1, "G") },
      defaultSectionOrder: buildSections(1),
    };
  }

  if (mode === "worst" || mode === "huge") {
    const isHuge = mode === "huge";
    const keyedFiles: KeyedSongFiles = {};

    AVAILABLE_KEYS.forEach((key, index) => {
      keyedFiles[key] = buildFiles(index === 0 ? realFiles : [], index === 0 ? 9 : (index % 4) + 1, key);
    });

    return {
      ...song,
      title: LONG_TITLE,
      artist: LONG_ARTIST,
      notes: LONG_NOTES,
      updatedAt: "2023-06-11T15:00:00.000Z",
      keyHistory: buildKeyHistory(isHuge ? 520 : 60),
      keyedFiles,
      defaultSectionOrder: buildSections(isHuge ? 60 : 24),
    };
  }

  return song;
}

/** Builds setlist rows by cycling the real rows and overriding what each one shows. */
function buildRows(realRows: SetlistSong[], count: number): SetlistSong[] {
  if (realRows.length === 0) {
    return [];
  }

  return Array.from({ length: count }, (_unused, index) => {
    const realRow = realRows[index % realRows.length];
    const override = ROW_OVERRIDES[index % ROW_OVERRIDES.length];
    const isRepeat = index >= realRows.length;

    return {
      ...realRow,
      id: isRepeat ? `${realRow.id}-fixture-${index}` : realRow.id,
      order: index + 1,
      title: override.title,
      artist: override.artist,
      key: override.key ?? realRow.key,
      notes: override.notes,
      song: {
        ...realRow.song,
        title: override.title,
        artist: override.artist,
        keyedFiles: override.keepCharts ? realRow.song.keyedFiles : {},
      },
    };
  });
}

/** Swaps a loaded setlist for the fixture the dev data mode asks for. */
function applySetlistFixture(setlist: Setlist, mode: DataMode = readDataMode()): Setlist {
  if (mode === "empty") {
    return { ...setlist, name: "A", songs: [] };
  }

  if (mode === "one") {
    const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    return { ...setlist, name: "PM", date: tomorrow, songs: buildRows(setlist.songs, 1) };
  }

  if (mode === "worst" || mode === "huge") {
    return {
      ...setlist,
      name: `${SETLIST_NAMES[0]} (9:00 AM + 11:15 AM)`,
      date: "2023-06-11T15:00:00.000Z",
      songs: buildRows(setlist.songs, mode === "huge" ? 200 : 14),
    };
  }

  return setlist;
}

export { DATA_MODES, applySetlistFixture, applySongFixture, readDataMode };
export type { DataMode };
