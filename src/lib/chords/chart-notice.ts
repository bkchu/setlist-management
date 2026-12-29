import { isSameDay, subDays } from "date-fns";
import { formatDayWithYear } from "@/lib/dates";
import type { SongFile } from "@/types";
import { pluralize } from "@/lib/pluralize";
import {
  isMovable,
  isReadingStatus,
  isUnread,
  needsKeyAnswer,
  pickCharts,
  toChartLabel,
} from "./chart-key";
import type { ChartSource } from "./chart-key";
import { getCapoFret, isLabelForKey, isSameKey } from "./chord";
import { countHalfSteps, describeDistance } from "./key-steps";

type NoticeAction =
  /** Opens the close-ups of the unsure chords. */
  | { type: "check"; label: string }
  /** Has the chart's chords found again. */
  | { type: "read"; label: string }
  /** Fetches chords that are already found. */
  | { type: "load"; label: string }
  /** Saves the key that is on the page; `doubt` is what to ask first when the page's own chords say otherwise. */
  | {
      type: "set-key";
      label: string;
      key: string;
      doubt?: KeyDoubt;
      isLikely?: boolean;
      /** The doubt was already asked, and the answer is still this key. */
      isOverruling?: boolean;
    }
  /** Asks for the key on the page out of all of them. */
  | { type: "pick-page-key"; label: string }
  | { type: "hide-original"; label: string }
  /** Drops the key this person last played the song in. */
  | { type: "keep-team-key"; label: string }
  | { type: "keep-own-key"; label: string; key: string };
type KeyDoubt = { text: string; confirmLabel: string };
type ChartNotice = {
  text: string;
  /** The first one is the likely answer. */
  actions: NoticeAction[];
  /** Something is under way and the person only has to wait: what that is, and what to say when it takes longer than usual. */
  wait?: { key: string; text: string; slowText: string; offlineText: string };
};
type NoticeChart = Pick<SongFile, "name" | "musicalKey" | "reading">;
type ChartNoticeInput = {
  chart: NoticeChart;
  askedKey: string | undefined;
  isReading: boolean;
  /** The chart's chords are found, but fetching them went wrong. */
  hasLoadFailed?: boolean;
  /** Something keeps the song's charts from being moved, so doubts about a moved chord can wait. */
  isWrongKey?: boolean;
  /** Reading this chart would not help, because another page can't be moved. */
  isReadingPointless?: boolean;
};

/** Says why a key is probably not the one on the page, or returns undefined when the page's chords fit it. */
function describeKeyDoubt(
  readKey: string | undefined,
  musicalKey: string,
): KeyDoubt | undefined {
  if (!readKey || isLabelForKey(musicalKey, readKey)) {
    return undefined;
  }

  const hasCapo = getCapoFret(musicalKey, readKey) !== undefined;

  return {
    text: `${hasCapo ? `A capo may make it sound in ${musicalKey}, but the` : "The"} chords look written in ${readKey}. Keep ${musicalKey} anyway?`,
    confirmLabel: `Keep ${musicalKey}`,
  };
}

/** Says what about a chart keeps it in the key it is written in. */
function describeFixedChart(status: NonNullable<NoticeChart["reading"]>["status"] | undefined): string {
  switch (status) {
    case "sheet_music": {
      return "Sheet music can't change key";
    }
    case "no_chords": {
      return "No chords were found";
    }
    default: {
      return "Only a PDF or a photo can change key";
    }
  }
}

/** Words the one thing that keeps a chart from being in the asked key, or that is left to check about it, with what to do next. */
function getChartNotice({
  chart,
  askedKey,
  isReading,
  hasLoadFailed,
  isWrongKey,
  isReadingPointless,
}: ChartNoticeInput): ChartNotice | undefined {
  const { musicalKey, reading } = chart;
  const pageKey = reading?.key ? toChartLabel(reading.key) : null;

  if (needsKeyAnswer(chart) && musicalKey && pageKey) {
    return {
      text: `Is this chart written in ${pageKey} or ${musicalKey}? The chords look like ${reading?.key}. Your answer is for the whole team.`,
      actions: [
        { type: "set-key", label: `Written in ${pageKey}`, key: pageKey, isLikely: true },
        {
          type: "set-key",
          label: `Written in ${musicalKey}`,
          key: musicalKey,
          doubt: describeKeyDoubt(reading?.key, musicalKey),
        },
      ],
    };
  }

  if (!askedKey || (musicalKey && isSameKey(musicalKey, askedKey))) {
    const misprintCount = isMovable(chart) ? (reading?.misprintCount ?? 0) : 0;

    return misprintCount > 0
      ? {
          text: `${pluralize(misprintCount, "chord")} may be wrong, marked "?".`,
          actions: [{ type: "check", label: "Check chords" }],
        }
      : undefined;
  }

  if (isReading) {
    return {
      text: `Changing to ${askedKey}, about 12 seconds.`,
      actions: [],
      wait: {
        key: askedKey,
        text: `Changing to ${askedKey}`,
        slowText: `Still changing to ${askedKey}. No need to wait here.`,
        offlineText: `You're offline. ${askedKey} comes once you're back.`,
      },
    };
  }

  if (isMovable(chart)) {
    if (hasLoadFailed) {
      return {
        text: `Couldn't load the chords, so this chart is still in ${musicalKey}.`,
        actions: [{ type: "load", label: "Try again" }],
      };
    }

    const unsureCount = reading?.unsureCount ?? 0;

    return unsureCount > 0 && !isWrongKey
      ? {
          text: `${pluralize(unsureCount, "chord")} may be wrong, marked "?".`,
          actions: [{ type: "check", label: "Check chords" }],
        }
      : undefined;
  }

  if (isUnread(chart)) {
    if (isReadingPointless) {
      return musicalKey ? { text: `This chart is written in ${musicalKey}.`, actions: [] } : undefined;
    }

    return reading
      ? {
          text: `Couldn't read this chart${musicalKey ? `, so it's still in ${musicalKey}` : ""}. A sharper photo or a PDF may work.`,
          actions: [{ type: "read", label: "Try again" }],
        }
      : {
          text: musicalKey ? `This chart is written in ${musicalKey}.` : "This chart has no key yet.",
          actions: [{ type: "read", label: `Show in ${askedKey}` }],
        };
  }

  const reason = describeFixedChart(reading?.status);

  return musicalKey
    ? { text: `${reason}, so this stays in ${musicalKey}.`, actions: [] }
    : {
        // Offering the team's key would settle it with one careless tap; nothing on the page says it is that one.
        text: `${reason}. Which key is this chart written in?`,
        actions: [{ type: "pick-page-key", label: "Set key" }],
      };
}

/** Says why a song can't be shown in any other key, or returns undefined when at least one other key would show something. */
function getFixedReason(charts: NoticeChart[], uploadedKeys: string[]): string | undefined {
  const [first] = charts;
  const canStillMove = charts.some(
    (chart) =>
      isMovable(chart) || isUnread(chart) || isReadingStatus(chart) || needsKeyAnswer(chart),
  );

  if (!first || canStillMove || new Set(uploadedKeys).size > 1) {
    return undefined;
  }

  const reason = describeFixedChart(first.reading?.status);

  if (first.musicalKey) {
    return `${reason}, so this stays in ${first.musicalKey}.`;
  }

  return first.reading?.status === "no_chords"
    ? `${reason}, so its key can't change.`
    : `${reason}.`;
}

/**
 * Finds the one thing to say about a song's charts, so two pages never talk over each other.
 * What someone can act on or wait for comes first, or a page without chords would hide the question on the next one.
 */
function findNoticedChart<Chart extends NoticeChart>(
  charts: Chart[],
  input: Omit<ChartNoticeInput, "chart">,
): { chart: Chart; notice: ChartNotice } | undefined {
  const noticed = charts.flatMap((chart) => {
    const notice = getChartNotice({ chart, ...input });

    return notice ? [{ chart, notice }] : [];
  });
  const pressing = noticed.find(({ notice }) => notice.actions.length > 0 || notice.wait);

  // Once the song is in the asked key, a page that could not move had nothing to move.
  return pressing ?? (input.isWrongKey === false ? undefined : noticed[0]);
}

/** Says how far a key is from the one the song's chart was uploaded in, unless nobody is sure which one that is. */
function describeSongKey(song: ChartSource, key: string): string {
  const { files } = pickCharts(song, key);

  return files.some(needsKeyAnswer)
    ? "First, set the key this chart is written in."
    : describeDistance(files[0]?.musicalKey, key);
}

/** Says what a new key means for everyone, before it is saved. */
function describeTeamChange(oldKey: string, newKey: string): string {
  const halfSteps = countHalfSteps(oldKey, newKey);

  return halfSteps === 0
    ? `Same key, called ${newKey} for the whole team.`
    : `${oldKey} to ${newKey} for the whole team, ${pluralize(Math.abs(halfSteps), "half step")} ${halfSteps > 0 ? "up" : "down"}.`;
}

/** Says that the team's key changed, or returns undefined when it is the same key under another name. */
function describeKeyChange(oldKey: string, newKey: string): string | undefined {
  return isSameKey(oldKey, newKey) ? undefined : `Team's key changed from ${oldKey} to ${newKey}`;
}

/** Names the chords someone plays in place of the team's. With a capo those are shapes, because calling them a key would pass for the song's. */
function describeShape(teamKey: string, key: string): string {
  const fret = getCapoFret(teamKey, key);

  return fret ? `${key} shapes, capo ${fret}` : `${key} chords`;
}

type OwnChart = {
  /** Says that it was this person's doing, and when. */
  text: string;
  /** Names what a tap does to undo it. */
  undoLabel: string;
};

/** Says how long ago someone picked something, in words that finish a sentence. */
function describeDay(date: Date, now: Date): string {
  if (isSameDay(date, now)) {
    return " today";
  }

  return isSameDay(date, subDays(now, 1))
    ? " yesterday"
    : ` on ${formatDayWithYear(date, "MMM d", now)}`;
}

/** Tells someone on the setlist that they changed their own chart of a song, and how to undo it. */
function describeOwnChart(
  { teamKey, key, pickedAt }: { teamKey: string; key: string; pickedAt?: string },
  now = new Date(),
): OwnChart {
  const fret = getCapoFret(teamKey, key);
  const day = pickedAt ? describeDay(new Date(pickedAt), now) : "";

  return fret
    ? { text: `You picked capo ${fret}, ${key} shapes${day}.`, undoLabel: "Remove capo" }
    : { text: `You switched your chart to ${key}${day}.`, undoLabel: `Back to ${teamKey}` };
}

export {
  describeKeyChange,
  describeKeyDoubt,
  describeOwnChart,
  describeShape,
  describeSongKey,
  describeTeamChange,
  findNoticedChart,
  getChartNotice,
  getFixedReason,
};
export type { ChartNotice, KeyDoubt, NoticeAction, OwnChart };
