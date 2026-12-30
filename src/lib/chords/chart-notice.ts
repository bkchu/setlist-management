import { isSameDay, subDays } from "date-fns";
import { formatDayWithYear } from "@/lib/dates";
import type { KeyAuthor, SongFile } from "@/types";
import {
  isMovable,
  isReadingStatus,
  isUnread,
  pickCharts,
} from "./chart-key";
import type { ChartSource } from "./chart-key";
import { getCapoFret, isLabelForKey, isSameKey } from "./chord";

type NoticeAction =
  /** Opens the close-ups of the unsure chords. */
  | { type: "check"; label: string; count?: number }
  /** Has the chart's chords found again. */
  | { type: "read"; label: string }
  /** Fetches chords that are already found. */
  | { type: "load"; label: string }
  | { type: "hide-original"; label: string }
  | { type: "keep-own-key"; label: string; detail: string; key: string }
  /** Gives everyone the key back that this person just changed. */
  | { type: "undo-key"; label: string }
  /** Opens where the song gets another chart. */
  | { type: "add-chart"; label: string };
type KeyDoubt = { text: string; confirmLabel: string };
type ChartNotice = {
  /** What to do about it goes on a line of its own, after what is the case. */
  text: string;
  /** The line of the text that keeps someone from playing along. */
  alert?: string;
  /** The first one is the likely answer. */
  actions: NoticeAction[];
  /** Something is under way and the person only has to wait: what that is, and what to say when it takes longer than usual. */
  wait?: {
    key: string;
    text: string;
    slowText: string;
    offlineText: string;
    /** What the page is good for until then. */
    meanwhile?: string;
  };
  /** Nothing the app can do shows this chart in the asked key. */
  isStuck?: boolean;
};
type NoticeChart = Pick<SongFile, "name" | "musicalKey" | "reading">;
type ReadingStatus = NonNullable<NoticeChart["reading"]>["status"];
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
function describeFixedChart(
  status: ReadingStatus | undefined,
  askedKey = "another key",
): string {
  switch (status) {
    case "sheet_music": {
      return `The app can't change printed notes to ${askedKey}.`;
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
  const reason = describeFixedChart(reading?.status, askedKey);

  if (musicalKey) {
    return `This chart is in ${musicalKey}. ${reason}`;
  }

  return reading?.status === "no_chords" ? reason : `${reason} Check that this one is in ${askedKey}.`;
}

/** Tells a player about a chart nobody can move, and what a guitarist can do about it. */
function describeStuckForPlayer(
  chartKey: string,
  teamKey: string,
): Pick<ChartNotice, "text" | "alert"> {
  const fret = getCapoFret(teamKey, chartKey);
  const alert = `This chart is in ${chartKey}, not ${teamKey}.`;

  return { alert, text: fret ? `${alert}\nOn guitar, use capo ${fret}.` : alert };
}

/** Says what the marks on the page mean, and offers to go through them. */
function describeGuesses(count: number): ChartNotice {
  return {
    text: `The app isn't sure of the ${count === 1 ? "chord" : `${count} chords`} marked "?".`,
    actions: [{ type: "check", label: count === 1 ? "Check it" : "Check them", count }],
  };
}

/** Counts the chords a notice is about when it is only about chords that may be wrong, which leaves the chart fine to play from. */
function countDoubts({ actions: [first] }: ChartNotice): number {
  return first?.type === "check" ? (first.count ?? 0) : 0;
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
      ? describeGuesses(Math.max(misprintCount, reading?.unsureCount ?? 0))
      : undefined;
  }

  if (isReading) {
    const change = ownFret
      ? `your chart to capo ${ownFret} (${askedKey} shapes)`
      : `the chart to ${askedKey}`;

    const isTeamChart =
      Boolean(musicalKey && ownFret) && getCapoFret(musicalKey ?? "", askedKey) === ownFret;

    return {
      text: `Changing ${change}, about 25 seconds.`,
      actions: [],
      wait: {
        key: askedKey,
        text: `Changing ${change}`,
        slowText: `Still changing ${change}. No need to wait here.`,
        offlineText: `You're offline. The chart changes once you're back.`,
        meanwhile: isTeamChart ? "Until then, play without a capo." : undefined,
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

    return unsureCount > 0 && !isWrongKey ? describeGuesses(unsureCount) : undefined;
  }

  if (isUnread(chart)) {
    if (isReadingPointless) {
      return musicalKey ? { text: `This chart is in ${musicalKey}.`, actions: [] } : undefined;
    }

    return hasFailed(chart)
      ? describeFailure(chart)
      : {
          text: musicalKey ? `This chart is in ${musicalKey}.` : "This chart has no key yet.",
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
    ? `The chart is in ${writtenKey}.`
    : `The original chart is in ${writtenKey}. Everyone will see it in ${key}.`;
}

/** Says what a new key means for everyone, before it is saved. */
function describeTeamChange(oldKey: string, newKey: string): string {
  return isSameKey(oldKey, newKey)
    ? `Same key, called ${newKey} from now on.`
    : "The app won't message the team, so let them know.";
}

/** Says that a chart is shown in another key than its own, to one person only, and what ends that. */
function describePreview(shownKey: string, end: "leave this page" | "close this chart"): string {
  return `Only you see it in ${shownKey}, until you ${end}.`;
}

/** Names a day the way people say it, to follow what happened then. */
function describeDay(date: Date, now: Date): string {
  if (isSameDay(date, now)) {
    return "today";
  }

  return isSameDay(date, subDays(now, 1))
    ? "yesterday"
    : `on ${formatDayWithYear(date, "MMM d", now)}`;
}

/** Names who set a key, or returns undefined when nobody knows anymore. */
function nameAuthor(author: KeyAuthor | undefined): string | undefined {
  return author?.isYou ? "You" : author?.name;
}

/** Says who changed the team's key and when, or returns undefined when it is the same key under another name. */
function describeKeyChange(
  oldKey: string,
  newKey: string,
  author?: KeyAuthor,
  now = new Date(),
): string | undefined {
  if (isSameKey(oldKey, newKey)) {
    return undefined;
  }

  const who = nameAuthor(author);
  const what = who ? `${who} changed the key` : "The team's key changed";
  const day = author ? describeDay(new Date(author.setAt), now) : "";

  return `${[what, "from", oldKey, "to", newKey, day].filter(Boolean).join(" ")}.`;
}

/** Says who picked the key the team plays in now, when, and what it was before; nothing when nobody knows. */
function describeKeyAuthor(key: string, author: KeyAuthor | undefined, now = new Date()): string {
  const who = nameAuthor(author);

  if (!author || !who) {
    return "";
  }

  const day = describeDay(new Date(author.setAt), now);

  return author.previousKey
    ? `${who} changed it from ${author.previousKey} to ${key} ${day}.`
    : `${who} picked ${key} ${day}.`;
}

type OwnChart = {
  /** Says that it was this person's doing, and when. */
  text: string;
  /** Names what a tap does to undo it. */
  undoLabel: string;
};

/** Tells someone on the setlist about the capo they picked, and how to undo it; nothing for someone who plays what the team plays. */
function describeOwnChart(
  { teamKey, key, pickedAt }: { teamKey: string; key: string; pickedAt?: string },
  now = new Date(),
): OwnChart | undefined {
  const fret = getCapoFret(teamKey, key);
  const day = pickedAt ? ` ${describeDay(new Date(pickedAt), now)}` : "";

  return fret
    ? {
        text: `You picked capo ${fret} (${key} shapes)${day}, just for you.`,
        undoLabel: "Back to no capo",
      }
    : undefined;
}

export {
  countDoubts,
  describeKeyAuthor,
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
