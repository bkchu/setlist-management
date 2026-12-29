import { isMovable, isReadingStatus } from "@/lib/chords/chart-key";
import { describeShape, findNoticedChart } from "@/lib/chords/chart-notice";
import type { ChartNotice } from "@/lib/chords/chart-notice";
import { getCapoFret, isSameKey } from "@/lib/chords/chord";
import type { KeyShift } from "@/lib/chords/chord";
import type { SlideItem, SongFile } from "@/types";
import { isCorrected } from "./chord-layout";

/** What changed about a song's team key since this person last looked. */
type KeyChange = {
  text: string;
  /** The own key they lose by it. */
  droppedKey?: string;
};
type ViewerNoticeInput = {
  slide: SlideItem;
  teamKey?: string;
  isOriginalShown: boolean;
  change?: KeyChange;
  /** The own key this person last played the song in, in any setlist. */
  lastOwnKey?: string;
};
type ShownChart = Pick<SongFile, "id" | "name" | "musicalKey" | "reading">;
type ViewerNotice = { chart: Pick<SongFile, "id" | "name">; notice: ChartNotice };

/** Tells whether a slide's chords are drawn in another key than the one on the page. */
function isMoved(slide: SlideItem): boolean {
  return Boolean(slide.shift && slide.chordPages);
}

/** Tells whether anything is drawn over a slide's page, so there is an original to go back to. */
function hasDrawnChords(slide: SlideItem): boolean {
  return (
    isMoved(slide) ||
    // While its key is in doubt a chart stays untouched.
    (isMovable(slide) &&
      Boolean(slide.chordPages?.some((page) => page.chords.some(isCorrected))))
  );
}

/** Names the key a musician really has in front of them, whichever one was asked for. */
function getKeyOnScreen(slide: SlideItem, isOriginalShown: boolean): string {
  return isMoved(slide) && !isOriginalShown ? (slide.keyInfo ?? "") : (slide.musicalKey ?? "");
}

/** Tells whether the key on screen is not surely the team's; whoever reads another one has to know it, picked or not. */
function isOffTeamKey(
  keyOnScreen: string,
  teamKey: string | undefined,
  doubtfulKeys: string[],
): boolean {
  return Boolean(teamKey && (doubtfulKeys.length > 0 || !isSameKey(keyOnScreen, teamKey)));
}

/** Finds the move that shows a chart's chords as the team plays them, or none when that is how they are written. */
function getTeamShift(slide: SlideItem, teamKey: string | undefined): KeyShift | undefined {
  return teamKey && slide.musicalKey && !isSameKey(slide.musicalKey, teamKey)
    ? { from: slide.musicalKey, to: teamKey }
    : undefined;
}

/** Offers the key a person last played this song in, when a capo still gets them from there to the team's. */
function offerLastKey(
  { keyInfo }: SlideItem,
  teamKey: string | undefined,
  lastOwnKey: string | undefined,
): ChartNotice | undefined {
  const isOnTeamKey = Boolean(teamKey && keyInfo && isSameKey(teamKey, keyInfo));

  return teamKey && lastOwnKey && isOnTeamKey && getCapoFret(teamKey, lastOwnKey)
    ? {
        text: `You've played this with ${lastOwnKey} shapes before.`,
        actions: [
          {
            type: "keep-own-key",
            label: `Play ${describeShape(teamKey, lastOwnKey)}`,
            key: lastOwnKey,
          },
          { type: "keep-team-key", label: "No capo" },
        ],
      }
    : undefined;
}

/** Tells whether a slide is about to show another key than the one on it now. */
function isChangingKey(slide: SlideItem): boolean {
  return Boolean(
    slide.isWrongKey && (slide.isReadingChords || slide.charts?.some(isReadingStatus)),
  );
}

/** Finds the one thing to say about the key on screen, or nothing when it is the asked key and nothing changed. */
function getViewerNotice({
  slide,
  teamKey,
  isOriginalShown,
  change,
  lastOwnKey,
}: ViewerNoticeInput): ViewerNotice | undefined {
  if (slide.isLoadingChords) {
    return undefined;
  }

  if (isOriginalShown && hasDrawnChords(slide)) {
    return {
      chart: slide,
      notice: isMoved(slide)
        ? {
            text: `This is the original chart, in ${slide.musicalKey}.`,
            actions: [{ type: "hide-original", label: `Show in ${slide.keyInfo}` }],
          }
        : {
            text: "This is the original chart, without the fixed chords.",
            actions: [{ type: "hide-original", label: "Show fixed chords" }],
          },
    };
  }

  // A page that is fine by itself can still wait for the other page of its song.
  const others = slide.isWrongKey ? (slide.charts ?? []).filter(({ id }) => id !== slide.id) : [];
  const found = findNoticedChart<ShownChart>([slide as ShownChart, ...others], {
    askedKey: slide.keyInfo,
    isReading: isChangingKey(slide),
    hasLoadFailed: slide.hasLoadFailed,
    isWrongKey: slide.isWrongKey,
    isReadingPointless: !slide.unreadCharts?.length,
  });

  if (!change) {
    const offer = offerLastKey(slide, teamKey, lastOwnKey);

    if (!offer || !found) {
      return offer ? { chart: slide, notice: offer } : found;
    }

    // Checking chords can wait; the key someone plays in can't, so both fit on one line.
    return found.notice.actions.every(({ type }) => type === "check") && !found.notice.wait
      ? {
          chart: found.chart,
          notice: {
            text: `${found.notice.text} ${offer.text}`,
            actions: [...found.notice.actions, ...offer.actions.slice(0, 1)],
          },
        }
      : found;
  }

  const keepActions =
    change.droppedKey && teamKey
      ? [
          {
            type: "keep-own-key" as const,
            label: getCapoFret(teamKey, change.droppedKey)
              ? `Keep ${describeShape(teamKey, change.droppedKey)}`
              : `Keep my chart in ${change.droppedKey}`,
            key: change.droppedKey,
          },
          {
            type: "keep-team-key" as const,
            label: getCapoFret(teamKey, change.droppedKey) ? "No capo" : `Play in ${teamKey}`,
          },
        ]
      : [];

  const foundActions = found?.notice.actions ?? [];
  // A question about the page's key comes first; everything else leaves room for the own key.
  const isAsking = foundActions.some(({ type }) => type === "set-key" || type === "pick-page-key");

  return {
    chart: found?.chart ?? slide,
    notice: {
      text: [`${change.text}.`, found?.notice.text].filter(Boolean).join(" "),
      actions: isAsking
        ? foundActions
        : [...foundActions, ...keepActions.slice(0, foundActions.length > 0 ? 1 : 2)],
      wait: found?.notice.wait,
    },
  };
}

export {
  getKeyOnScreen,
  getTeamShift,
  getViewerNotice,
  hasDrawnChords,
  isChangingKey,
  isMoved,
  isOffTeamKey,
};
export type { KeyChange };
