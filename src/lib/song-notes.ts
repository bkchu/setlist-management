import { normalizeSectionOrder } from "@/types";
import type { SectionOrder, SectionType, Setlist, SetlistSong } from "@/types";

/** How a song is played in one setlist. */
type SongNotes = { notes: string; sectionOrder: SectionOrder };
type LastNotes = SongNotes & { date: string };
/** The notes this device has shown, by the id of the song in the setlist. */
type SeenNotes = Record<string, string>;
type NotedSong = Pick<SetlistSong, "notes" | "sectionOrder"> & {
  song: Pick<SetlistSong["song"], "defaultSectionOrder">;
};

const STORAGE_PREFIX = "setlist-notes:";
const SEPARATOR = /^(?:\s|->|=>|[→–—>,/|;.+&-])+/;
const REPEAT_BEFORE = /^\(?(\d)\s?[x×*]\s*(?=[a-z])/i;
const REPEAT_AFTER = /^\s*\(?(?:[x×*]\s?(\d)|(\d)\s?[x×*])\)?(?![a-z\d])/i;
const ORDER_HEADING = /^\s*(?:(?:song|section)\s+)?(?:order|arrangement|roadmap|map)\s*:/i;
const SHORTEST_ORDER = 3;
const SECTION_WORDS: Array<{ type: SectionType; label: string; words: string }> = [
  { type: "prechorus", label: "Pre-chorus", words: "pre[- ]?chorus|pre[- ]?ch|pre|pc" },
  { type: "instrumental", label: "Instrumental", words: "instrumental|instr?" },
  { type: "interlude", label: "Interlude", words: "interlude|inter" },
  { type: "intro", label: "Intro", words: "intro" },
  { type: "verse", label: "Verse", words: "verse|vs|v" },
  { type: "chorus", label: "Chorus", words: "chorus|ch|c" },
  { type: "bridge", label: "Bridge", words: "bridge|br|b" },
  { type: "outro", label: "Outro", words: "outro|ending|end" },
  { type: "tag", label: "Tag", words: "tag" },
];
const SECTIONS = SECTION_WORDS.map(({ type, label, words }) => ({
  type,
  label,
  // The number may be glued on, but the 3 of "b 3x" and the x of "bx3" say how often.
  pattern: new RegExp(`^(${words})(?:\\s?(\\d)(?!\\s?[x×*\\d]))?(?![a-wyz]|x(?!\\s?\\d))`, "i"),
}));

/** Reads one line as an order of song parts, or returns undefined when anything else is in it. */
function parseOrderLine(line: string): SectionOrder | undefined {
  const order: SectionOrder = [];
  let isMoreThanChords = false;
  let rest = line.replace(ORDER_HEADING, "").replace(SEPARATOR, "").trimEnd();

  while (rest) {
    const before = REPEAT_BEFORE.exec(rest);

    rest = rest.slice(before?.[0].length ?? 0);

    const section = SECTIONS.map(({ type, label, pattern }) => ({
      type,
      label,
      match: pattern.exec(rest),
    })).find(({ match }) => match);

    if (!section?.match) {
      return undefined;
    }

    const [text, word, number] = section.match;

    rest = rest.slice(text.length);

    const after = REPEAT_AFTER.exec(rest);

    rest = rest.slice(after?.[0].length ?? 0).replace(/^\)/, "").replace(SEPARATOR, "");
    isMoreThanChords ||= !/^[cb]$/i.test(word);
    order.push({
      id: "",
      type: section.type,
      label: number ? `${section.label} ${number}` : section.label,
      repeat: Number(before?.[1] ?? after?.[1] ?? after?.[2] ?? 1) || 1,
    });
  }

  return order.length >= SHORTEST_ORDER && isMoreThanChords
    ? normalizeSectionOrder(order)
    : undefined;
}

/** Finds a song order typed into notes, like "v1 c v2 c b x3 c", with the notes that are left without it. */
function findSectionOrder(notes: string): SongNotes | undefined {
  const lines = notes.split("\n");

  for (const [position, line] of lines.entries()) {
    const sectionOrder = parseOrderLine(line);

    if (sectionOrder) {
      return { sectionOrder, notes: lines.filter((_line, index) => index !== position).join("\n").trim() };
    }
  }

  return undefined;
}

/** Gathers what a song's team has to know to play it in this setlist, or returns undefined when nobody noted anything. */
function getSongNotes({ notes, sectionOrder, song }: NotedSong): SongNotes | undefined {
  const found = {
    notes: notes?.trim() ?? "",
    sectionOrder: sectionOrder ?? song.defaultSectionOrder ?? [],
  };

  return found.notes || found.sectionOrder.length > 0 ? found : undefined;
}

/** Finds what was last noted for each song in another setlist, by song id. */
function listLastNotes(
  setlists: Setlist[],
  currentSetlistId: string | undefined,
): Map<string, LastNotes> {
  const lastNotes = new Map<string, LastNotes>();

  for (const { id: setlistId, date, songs } of setlists) {
    for (const { songId, notes, sectionOrder } of setlistId === currentSetlistId ? [] : songs) {
      const known = lastNotes.get(songId);
      const found = { notes: notes?.trim() ?? "", sectionOrder: sectionOrder ?? [], date };

      if (found.notes && (!known || new Date(known.date) < new Date(date))) {
        lastNotes.set(songId, found);
      }
    }
  }

  return lastNotes;
}

/** Boils a song's notes down to a text that changes when they do. */
function signNotes(songNotes: SongNotes | undefined): string {
  return songNotes
    ? JSON.stringify([
        songNotes.notes,
        songNotes.sectionOrder.map(({ type, label, repeat = 1 }) => [type, label, repeat]),
      ])
    : "";
}

/** Reads which notes this device has shown; Safari throws on storage access in some private modes, which reads as none. */
function readSeenNotes(setlistId: string): SeenNotes {
  try {
    return JSON.parse(window.localStorage.getItem(STORAGE_PREFIX + setlistId) ?? "{}") ?? {};
  } catch {
    return {};
  }
}

/** Remembers which notes this device has shown, or does nothing where storage is unavailable. */
function saveSeenNotes(setlistId: string, seen: SeenNotes): void {
  try {
    window.localStorage.setItem(STORAGE_PREFIX + setlistId, JSON.stringify(seen));
  } catch {
    // They just count as seen until the page closes.
  }
}

export {
  findSectionOrder,
  getSongNotes,
  listLastNotes,
  readSeenNotes,
  saveSeenNotes,
  signNotes,
};
export type { LastNotes, SeenNotes, SongNotes };
