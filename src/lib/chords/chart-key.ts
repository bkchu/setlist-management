import { AVAILABLE_KEYS } from "@/types";
import type { MusicalKey, Song, SongFile } from "@/types";
import { isImage, isPDF } from "@/lib/utils";
import { isLabelForKey, isSameKey } from "./chord";
import type { KeyShift } from "./chord";

type ChartPick = {
  files: SongFile[];
  /** How far to move the chords; missing when the charts are shown as uploaded. */
  shift?: KeyShift;
  /** The charts could not be shown in the key that was asked for. */
  isWrongKey: boolean;
  /** The charts whose chords have to be read before the asked key can be shown. */
  unread?: SongFile[];
};

type ChartSource = Pick<Song, "files" | "keyedFiles">;

/** Names the key a chart is filed under for the key its chords are in; a minor song is filed under its own letter, so Em goes under E. */
function toChartLabel(key: string): MusicalKey | null {
  const root = key.replace(/m$/, "");

  return (
    AVAILABLE_KEYS.find((label) => label === root) ??
    AVAILABLE_KEYS.find((label) => isSameKey(label, root)) ??
    null
  );
}

/** Lists every chart of a song in the order they were added, whatever key each one is in. */
function listCharts(song: ChartSource): SongFile[] {
  const keyed = Object.entries(song.keyedFiles ?? {}).flatMap(([musicalKey, files]) =>
    (files ?? []).map((file) => ({ ...file, musicalKey })),
  );

  return [...keyed, ...(song.files ?? [])].sort((first, second) =>
    first.createdAt.localeCompare(second.createdAt),
  );
}

/** Groups a song's charts by the key they are in, first added first; two images of one song usually sit in one group. */
function groupChartsByKey(song: ChartSource): Array<{ key: string; files: SongFile[] }> {
  const groups: Array<{ key: string; files: SongFile[] }> = [];

  listCharts(song).forEach((file) => {
    if (!file.musicalKey) {
      return;
    }

    const group = groups.find(({ key }) => key === file.musicalKey);

    if (group) {
      group.files.push(file);
    } else {
      groups.push({ key: file.musicalKey, files: [file] });
    }
  });

  return groups;
}

/** Tells whether a read chart waits for someone to say which key is on the page: the one it is saved under is not the one its chords are in. Chords written for a capo are in the key of their shapes. */
function needsKeyAnswer({
  musicalKey,
  reading,
}: Pick<SongFile, "musicalKey" | "reading">): boolean {
  const hasChords = reading?.status === "ready" || reading?.status === "review";

  return Boolean(
    hasChords && musicalKey && reading.key && !isLabelForKey(musicalKey, reading.key),
  );
}

/** Tells whether a chart's chords are found and measured from a key nobody doubts. A chord the reader was unsure of is drawn with a mark, but a doubtful key would make every chord wrong. */
function isMovable(file: Pick<SongFile, "musicalKey" | "reading">): boolean {
  const hasChords = file.reading?.status === "ready" || file.reading?.status === "review";

  return hasChords && !needsKeyAnswer(file);
}

/** Tells whether nothing about a chart stops the pages beside it from being shown in another key. */
function isSettled(file: SongFile): boolean {
  return isMovable(file) || file.reading?.status === "no_chords";
}

/** Tells whether a group of charts can be shown in any key: every page is read, and at least one has chords. */
function canMove(files: SongFile[]): boolean {
  return files.some(isMovable) && files.every(isSettled);
}

/** Tells whether a chart's chords can still be read: nobody has, or the last try failed. */
function isUnread(file: Pick<SongFile, "name" | "reading">): boolean {
  const status = file.reading?.status;

  return (!status || status === "failed") && (isImage(file.name) || isPDF(file.name));
}

/** Tells whether some device is finding a chart's chords right now. */
function isReadingStatus({ reading }: Pick<SongFile, "reading">): boolean {
  return reading?.status === "reading";
}

/** Tells whether a group of charts may be shown in any key once the rest of it is read. */
function canMoveOnceRead(files: SongFile[]): boolean {
  const isPending = (file: SongFile) => isUnread(file) || isReadingStatus(file);

  return files.some(isPending) && files.every((file) => isPending(file) || isSettled(file));
}

/** Lists both keys a chart may be in while nobody has said which one it is. */
function listDoubtfulKeys(file: Pick<SongFile, "musicalKey" | "reading">): string[] {
  return needsKeyAnswer(file)
    ? [file.musicalKey, toChartLabel(file.reading?.key ?? "")].filter((key) => key != null)
    : [];
}

/** Lists the charts to read before anyone picks a key, so the pick shows at once: none when a chart can move already, and never one whose last try failed. */
function listChartsToReadAhead(song: ChartSource): SongFile[] {
  const groups = [...groupChartsByKey(song).map((group) => group.files), song.files ?? []];

  if (groups.some(canMove)) {
    return [];
  }

  return (groups.find(canMoveOnceRead) ?? []).filter((file) => isUnread(file) && !file.reading);
}

/**
 * Picks the charts that show a song in a key: the ones written in it, else the first ones whose chords can be moved.
 * When neither exists, charts come back as uploaded and marked as being in the wrong key, with the ones to read to change that.
 */
function pickCharts(song: ChartSource, key: string | undefined): ChartPick {
  if (!key) {
    return { files: [], isWrongKey: false };
  }

  const groups = groupChartsByKey(song);
  const written =
    groups.find((group) => group.key === key) ?? groups.find((group) => isSameKey(group.key, key));

  if (written) {
    return { files: written.files, isWrongKey: false };
  }

  const movable = groups.find((group) => canMove(group.files));

  if (movable) {
    return { files: movable.files, shift: { from: movable.key, to: key }, isWrongKey: false };
  }

  const candidates = [...groups.map((group) => group.files), song.files ?? []].filter(
    (files) => files.length > 0,
  );
  const readable = candidates.find(canMoveOnceRead);

  // One answer unlocks a chart that is already read, which beats waiting for another one.
  const asking = candidates.find(
    (files) => files.some(needsKeyAnswer) && files.every((file) => needsKeyAnswer(file) || isSettled(file)),
  );

  if (asking) {
    return { files: asking, isWrongKey: true };
  }

  if (readable) {
    return { files: readable, isWrongKey: true, unread: readable.filter(isUnread) };
  }

  const files = candidates[0] ?? [];

  return { files, isWrongKey: files.length > 0 };
}

export {
  groupChartsByKey,
  isMovable,
  isReadingStatus,
  isUnread,
  listCharts,
  listChartsToReadAhead,
  listDoubtfulKeys,
  needsKeyAnswer,
  pickCharts,
  toChartLabel,
};
export type { ChartPick, ChartSource };
