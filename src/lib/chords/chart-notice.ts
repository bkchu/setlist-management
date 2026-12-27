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
    text: `The chords look like ${readKey}${hasCapo ? ", even if you play them with a capo" : ""}. Keep ${musicalKey} anyway?`,
    confirmLabel: `Keep ${musicalKey}`,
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
}: ChartNoticeInput): ChartNotice | undefined {
  const { musicalKey, reading } = chart;
  const pageKey = reading?.key ? toChartLabel(reading.key) : null;

  if (needsKeyAnswer(chart) && musicalKey && pageKey) {
    return {
      text: `Saved as ${musicalKey}, but its chords look like ${reading?.key}. Your answer is for the whole team.`,
      actions: [
        { type: "set-key", label: `Page is in ${pageKey}`, key: pageKey, isLikely: true },
        {
          type: "set-key",
          label: `Page is in ${musicalKey}`,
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
          text: `${pluralize(misprintCount, "chord")} ${misprintCount === 1 ? "looks" : "look"} left over from another key, marked "?".`,
          actions: [{ type: "check", label: "Check" }],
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
        text: `The chords didn't load, so this is still in ${musicalKey}.`,
        actions: [{ type: "load", label: "Try again" }],
      };
    }

    const unsureCount = reading?.unsureCount ?? 0;

    return unsureCount > 0 && !isWrongKey
      ? {
          text: `${pluralize(unsureCount, "chord")} may be wrong, marked "?".`,
          actions: [{ type: "check", label: "Check" }],
        }
      : undefined;
  }

  if (isUnread(chart)) {
    if (isReadingPointless) {
      return musicalKey ? { text: `This chart is in ${musicalKey}.`, actions: [] } : undefined;
    }

    return reading
      ? {
          text: `This chart couldn't be read${musicalKey ? `, so it's still in ${musicalKey}` : ""}. A sharper photo or a PDF may work.`,
          actions: [{ type: "read", label: "Try again" }],
        }
      : {
          text: musicalKey ? `This chart is in ${musicalKey}.` : "Nobody has said which key this is in.",
          actions: [{ type: "read", label: `Show in ${askedKey}` }],
        };
  }

  const reason = reading?.status === "sheet_music" ? "This is sheet music" : "No chords were found";

  return musicalKey
    ? { text: `${reason}, so it stays in ${musicalKey}.`, actions: [] }
    : {
        // Offering the team's key would settle it with one careless tap; nothing on the page says it is that one.
        text: `${reason}, so its key stays. Which key is it?`,
        actions: [{ type: "pick-page-key", label: "Set page key" }],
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

  const outcome = first.musicalKey
    ? `so it stays in ${first.musicalKey}`
    : "so its key can't change";

  switch (first.reading?.status) {
    case "sheet_music": {
      return `This is sheet music, ${outcome}.`;
    }
    case "no_chords": {
      return `No chords were found on this chart, ${outcome}.`;
    }
    default: {
      return `This file has no page to show, ${outcome}.`;
    }
  }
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
    ? "Set the page key first."
    : describeDistance(files[0]?.musicalKey, key);
}

/** Says what a new key means for everyone, before it is saved. */
function describeTeamChange(oldKey: string, newKey: string): string {
  const halfSteps = countHalfSteps(oldKey, newKey);

  return halfSteps === 0
    ? `Written as ${newKey} for everyone.`
    : `${oldKey} to ${newKey} for everyone, ${pluralize(Math.abs(halfSteps), "half step")} ${halfSteps > 0 ? "up" : "down"}.`;
}

/** Says that the team's key changed, or returns undefined when it is the same key under another name. */
function describeKeyChange(oldKey: string, newKey: string): string | undefined {
  return isSameKey(oldKey, newKey) ? undefined : `Key changed, ${oldKey} to ${newKey}`;
}

/** Names a key with the capo that makes it sound like the team's. */
function describeShape(teamKey: string, key: string): string {
  const fret = getCapoFret(teamKey, key);

  return fret ? `${key}, capo ${fret}` : key;
}

export {
  describeKeyChange,
  describeKeyDoubt,
  describeShape,
  describeSongKey,
  describeTeamChange,
  findNoticedChart,
  getChartNotice,
  getFixedReason,
};
export type { ChartNotice, KeyDoubt, NoticeAction };
