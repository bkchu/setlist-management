import { AVAILABLE_KEYS } from "@/types";
import type { MusicalKey, Song, SongFile } from "@/types";
import { isImage, isPDF } from "@/lib/utils";
import { getCapoFret, isLabelForKey, isSameKey } from "./chord";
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

/** Tells whether a group of charts can be shown in any key: every page is read, and at least one has chords. */
function canMove(files: SongFile[]): boolean {
  return (
    files.some((file) => file.reading?.status === "ready") &&
    files.every((file) => ["ready", "no_chords"].includes(file.reading?.status ?? ""))
  );
}

/** Tells whether a chart's chords can still be read: nobody has, or the last try failed. */
function isUnread(file: SongFile): boolean {
  const status = file.reading?.status;

  return (!status || status === "failed") && (isImage(file.name) || isPDF(file.name));
}

/** Tells whether a group of charts may be shown in any key once the rest of it is read. */
function canMoveOnceRead(files: SongFile[]): boolean {
  const isPending = (file: SongFile) => isUnread(file) || file.reading?.status === "reading";

  return (
    files.some(isPending) &&
    files.every(
      (file) => isPending(file) || ["ready", "no_chords"].includes(file.reading?.status ?? ""),
    )
  );
}

/** Tells whether a read chart is filed under a key its chords can't belong to, not even as shapes played with a capo. */
function isMisfiled({ musicalKey, reading }: SongFile): boolean {
  return Boolean(
    musicalKey &&
      reading?.status === "ready" &&
      reading.key &&
      !isLabelForKey(musicalKey, reading.key) &&
      getCapoFret(musicalKey, reading.key) === undefined,
  );
}

/** Tells whether a song can be shown in more than the one key its chart is written in. */
function canChangeKey(song: ChartSource): boolean {
  const groups = groupChartsByKey(song);

  return (
    groups.length > 1 ||
    groups.some((group) => canMove(group.files) || canMoveOnceRead(group.files)) ||
    canMoveOnceRead(song.files ?? [])
  );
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

  if (readable) {
    return { files: readable, isWrongKey: true, unread: readable.filter(isUnread) };
  }

  const files = candidates[0] ?? [];

  return { files, isWrongKey: files.length > 0 };
}

export {
  canChangeKey,
  groupChartsByKey,
  isMisfiled,
  isUnread,
  listCharts,
  pickCharts,
  toChartLabel,
};
export type { ChartPick, ChartSource };
