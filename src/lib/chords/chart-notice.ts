import { isSameDay, subDays } from "date-fns";
import { formatDayWithYear } from "@/lib/dates";
import type { SongFile } from "@/types";
import { pluralize } from "@/lib/pluralize";
import {
  isMovable,
  isReadingStatus,
  isUnread,
  pickCharts,
} from "./chart-key";
import type { ChartSource } from "./chart-key";
import { getCapoFret, isLabelForKey, isSameKey } from "./chord";
import { countHalfSteps } from "./key-steps";

type NoticeAction =
  /** Opens the close-ups of the unsure chords. */
  | { type: "check"; label: string }
  /** Has the chart's chords found again. */
  | { type: "read"; label: string }
  /** Fetches chords that are already found. */
  | { type: "load"; label: string }
  | { type: "hide-original"; label: string }
  /** Plays without a capo. */
  | { type: "keep-team-key"; label: string }
  | { type: "keep-own-key"; label: string; key: string }
  /** Opens the capos to pick from. */
  | { type: "pick-capo"; label: string };
type KeyDoubt = { text: string; confirmLabel: string };
type ChartNotice = {
  text: string;
  /** The first one is the likely answer. */
  actions: NoticeAction[];
  /** Something is under way and the person only has to wait: what that is, and what to say when it takes longer than usual. */
  wait?: { key: string; text: string; slowText: string; offlineText: string };
  /** Nothing the app can do shows this chart in the asked key. */
  isStuck?: boolean;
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
  /** The capo that makes the asked chords sound in the team's key, when they are one person's own. */
  ownFret?: number;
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
      return "The app can't change the key of sheet music.";
    }
    case "no_chords": {
      return "The app found no chords on this chart.";
    }
    default: {
      return "The app can only change the key of a PDF or a photo.";
    }
  }
}

/** Says that a chart stays as it is, and leaves the check to the person looking at it when nobody knows its key. */
function describeStuckChart({ musicalKey, reading }: NoticeChart, askedKey: string): string {
  const reason = describeFixedChart(reading?.status);

  if (musicalKey) {
    return `This chart is in ${musicalKey}. ${reason}`;
  }

  return reading?.status === "no_chords" ? reason : `${reason} Check that this one is in ${askedKey}.`;
}

/** Tells a player what to do with a chart nobody can move: a capo that makes it fit as it is, else ask for another. */
function describeStuckForPlayer(writtenKey: string, teamKey: string): string {
  const fret = getCapoFret(teamKey, writtenKey);

  return fret
    ? `This chart can't change to ${teamKey}. Play it as written with a capo on ${fret}, or ask for one in ${teamKey}.`
    : `This chart can't change to ${teamKey}. Ask for one in ${teamKey}.`;
}

/** Says how many chords are left to check, and how to find them on the page. */
function describeUnsure(count: number): string {
  return `${pluralize(count, "chord")} marked "?" may be wrong.`;
}

/** Tells whether the last try to read a chart went wrong. */
function hasFailed(chart: NoticeChart): boolean {
  return Boolean(chart.reading) && isUnread(chart);
}

/** Says that a chart could not be read, and what may help. */
function describeFailure({ musicalKey }: NoticeChart): ChartNotice {
  return {
    text: `Couldn't read this chart${musicalKey ? `, so it's still in ${musicalKey}` : ""}. A sharper photo or a PDF may work.`,
    actions: [{ type: "read", label: "Try again" }],
  };
}

/** Words the one thing that keeps a chart from being in the asked key, or that is left to check about it, with what to do next. */
function getChartNotice({
  chart,
  askedKey,
  isReading,
  hasLoadFailed,
  isWrongKey,
  isReadingPointless,
  ownFret,
}: ChartNoticeInput): ChartNotice | undefined {
  const { musicalKey, reading } = chart;

  // Nobody can ask for another key before the chart has one, so this can't wait for that.
  if (!musicalKey && hasFailed(chart) && !isReading && !isReadingPointless) {
    return describeFailure(chart);
  }

  if (!askedKey || (musicalKey && isSameKey(musicalKey, askedKey))) {
    const misprintCount = isMovable(chart) ? (reading?.misprintCount ?? 0) : 0;

    return misprintCount > 0
      ? {
          text: describeUnsure(misprintCount),
          actions: [{ type: "check", label: "Check chords" }],
        }
      : undefined;
  }

  if (isReading) {
    const change = ownFret
      ? `your chart to capo ${ownFret} (${askedKey} shapes)`
      : `the chart to ${askedKey}`;

    return {
      text: `Changing ${change}, about 12 seconds.`,
      actions: [],
      wait: {
        key: askedKey,
        text: `Changing ${change}`,
        slowText: `Still changing ${change}. No need to wait here.`,
        offlineText: `You're offline. The chart changes once you're back.`,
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
          text: describeUnsure(unsureCount),
          actions: [{ type: "check", label: "Check chords" }],
        }
      : undefined;
  }

  if (isUnread(chart)) {
    if (isReadingPointless) {
      return musicalKey ? { text: `This chart is written in ${musicalKey}.`, actions: [] } : undefined;
    }

    return hasFailed(chart)
      ? describeFailure(chart)
      : {
          text: musicalKey ? `This chart is written in ${musicalKey}.` : "This chart has no key yet.",
          actions: [{ type: "read", label: `Show in ${askedKey}` }],
        };
  }

  return { text: describeStuckChart(chart, askedKey), actions: [], isStuck: true };
}

/** Says why a song can't be shown in any other key, or returns undefined when at least one other key would show something. */
function getFixedReason(charts: NoticeChart[], uploadedKeys: string[]): string | undefined {
  const [first] = charts;
  const canStillMove = charts.some(
    (chart) =>
      isMovable(chart) || isUnread(chart) || isReadingStatus(chart),
  );

  if (!first || canStillMove || new Set(uploadedKeys).size > 1) {
    return undefined;
  }

  return describeFixedChart(first.reading?.status);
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

  // Once the song is in the asked key, a page that could not move had nothing to move; one whose key nobody knows may still be in another.
  return (
    pressing ??
    (input.isWrongKey === false
      ? noticed.find(({ chart }) => !chart.musicalKey)
      : noticed[0])
  );
}

/** Says what the team will see of a song's chart in a key; nothing where a notice says it, or nobody knows yet. */
function describeSongKey(song: ChartSource, key: string): string {
  const { files, isWrongKey } = pickCharts(song, key);
  const writtenKey = files[0]?.musicalKey;

  if (!writtenKey || isWrongKey) {
    return "";
  }

  return isSameKey(writtenKey, key)
    ? `The chart is written in ${writtenKey}.`
    : `The chart is written in ${writtenKey}. Everyone sees it in ${key}.`;
}

/** Says what a new key means for everyone, before it is saved. */
function describeTeamChange(oldKey: string, newKey: string): string {
  const halfSteps = countHalfSteps(oldKey, newKey);

  return halfSteps === 0
    ? `Same key, called ${newKey} from now on.`
    : `The team's key will be ${newKey}, ${pluralize(Math.abs(halfSteps), "half step")} ${halfSteps > 0 ? "up" : "down"} from ${oldKey}.`;
}

/** Says that a chart is shown in another key than its own, and that trying one changes nothing for anybody. */
function describePreview(writtenKey: string, shownKey: string): string {
  return `Written in ${writtenKey}, shown in ${shownKey}. Only you see this, and nothing is saved.`;
}

/** Says that the team's key changed, or returns undefined when it is the same key under another name. */
function describeKeyChange(oldKey: string, newKey: string): string | undefined {
  return isSameKey(oldKey, newKey)
    ? undefined
    : `The team's key changed from ${oldKey} to ${newKey}.`;
}

type OwnChart = {
  /** Says that it was this person's doing, and when. */
  text: string;
  /** Names what a tap does to undo it. */
  undoLabel: string;
};

/** Says how long ago someone picked something, in words that start a sentence. */
function describeDay(date: Date, now: Date): string {
  if (isSameDay(date, now)) {
    return "Today you";
  }

  return isSameDay(date, subDays(now, 1))
    ? "Yesterday you"
    : `On ${formatDayWithYear(date, "MMM d", now)} you`;
}

/** Tells someone on the setlist about the capo they picked, and how to undo it; nothing for someone who plays what the team plays. */
function describeOwnChart(
  { teamKey, key, pickedAt }: { teamKey: string; key: string; pickedAt?: string },
  now = new Date(),
): OwnChart | undefined {
  const fret = getCapoFret(teamKey, key);
  const you = pickedAt ? describeDay(new Date(pickedAt), now) : "You";

  return fret
    ? {
        text: `${you} picked capo ${fret} (${key} shapes), only for yourself.`,
        undoLabel: "Remove capo",
      }
    : undefined;
}

export {
  describeKeyChange,
  describeKeyDoubt,
  describeOwnChart,
  describePreview,
  describeSongKey,
  describeStuckForPlayer,
  describeTeamChange,
  findNoticedChart,
  getChartNotice,
  getFixedReason,
};
export type { ChartNotice, KeyDoubt, NoticeAction, OwnChart };
