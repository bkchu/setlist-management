import { isMovable, isReadingStatus } from "@/lib/chords/chart-key";
import { describeStuckForPlayer, findNoticedChart } from "@/lib/chords/chart-notice";
import type { ChartNotice, NoticeAction } from "@/lib/chords/chart-notice";
import { getCapoFret, isSameKey } from "@/lib/chords/chord";
import type { KeyShift } from "@/lib/chords/chord";
import type { DroppedCapo } from "@/lib/setlist-keys";
import type { SlideItem, SongFile } from "@/types";
import { isCorrected } from "./chord-layout";

/** What changed about a song's team key since this person last looked. */
type KeyChange = {
  text: string;
  /** The capo it cost them. */
  dropped?: DroppedCapo;
};
type ViewerNoticeInput = {
  slide: SlideItem;
  teamKey?: string;
  isOriginalShown: boolean;
  change?: KeyChange;
  /** The own key this person last played the song in, in any setlist. */
  lastOwnKey?: string;
  /** The team's key from before this person changed it a moment ago. */
  undoKey?: string;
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
    (isMovable(slide) &&
      Boolean(slide.chordPages?.some((page) => page.chords.some(isCorrected))))
  );
}

/** Names the key a musician really has in front of them, whichever one was asked for. */
function getKeyOnScreen(slide: SlideItem, isOriginalShown: boolean): string {
  return isMoved(slide) && !isOriginalShown ? (slide.keyInfo ?? "") : (slide.musicalKey ?? "");
}

/** Finds the move that shows a chart's chords as the team plays them, or none when that is how they are written. */
function getTeamShift(slide: SlideItem, teamKey: string | undefined): KeyShift | undefined {
  return teamKey && slide.musicalKey && !isSameKey(slide.musicalKey, teamKey)
    ? { from: slide.musicalKey, to: teamKey }
    : undefined;
}

/** Offers a capo, with the shapes it gives. */
function offerCapo(fret: number, shapeKey: string, label = "Use capo"): NoticeAction {
  return {
    type: "keep-own-key",
    label: `${label} ${fret}`,
    detail: `${shapeKey} shapes`,
    key: shapeKey,
  };
}

/** Offers the key a person last played this song in, when a capo still gets them from there to the team's. */
function offerLastKey(
  { keyInfo }: SlideItem,
  teamKey: string | undefined,
  lastOwnKey: string | undefined,
): ChartNotice | undefined {
  const isOnTeamKey = Boolean(teamKey && keyInfo && isSameKey(teamKey, keyInfo));
  const fret = teamKey && lastOwnKey ? getCapoFret(teamKey, lastOwnKey) : undefined;

  return lastOwnKey && isOnTeamKey && fret
    ? {
        text: "Last time you played this with a capo.",
        actions: [offerCapo(fret, lastOwnKey)],
      }
    : undefined;
}

/** Tells someone what to do with their capo now that the team's key changed under it. */
function offerDroppedCapo({ oldFret, fret, shapeKey }: DroppedCapo, teamKey: string): ChartNotice {
  const play = isSameKey(shapeKey, teamKey) ? `the same ${shapeKey} shapes` : "what you see";

  return {
    text: `Take capo ${oldFret} off and play ${play}.`,
    // Without the "or", the sentence and the button read as two opposite orders.
    actions: fret ? [offerCapo(fret, shapeKey, "Or use capo")] : [],
  };
}

/** Tells whether the app doubts any chord of a slide, so there is something to compare with the original. */
function hasDoubts({ reading }: SlideItem): boolean {
  return Boolean(reading?.unsureCount || reading?.misprintCount);
}

/** Names the chart as it was uploaded, with the way back to what this person had on screen and to the chords that look different from it. */
function describeOriginal(slide: SlideItem, teamKey: string | undefined): ChartNotice {
  const check: NoticeAction[] =
    isMovable(slide) && hasDoubts(slide) ? [{ type: "check", label: "Check chords" }] : [];

  if (!isMoved(slide)) {
    return {
      text: "This is the original chart, without the fixed chords.",
      actions: [{ type: "hide-original", label: "Show fixed chords" }, ...check],
    };
  }

  const fret = teamKey && slide.keyInfo ? getCapoFret(teamKey, slide.keyInfo) : undefined;
  const isInTeamKey = !teamKey || isSameKey(slide.musicalKey ?? "", teamKey);

  return {
    text: [
      `This is the original chart, in ${slide.musicalKey}${isInTeamKey ? "" : `, not ${teamKey}`}.`,
      "Only you see it.",
    ].join("\n"),
    actions: [
      { type: "hide-original", label: fret ? `Back to capo ${fret}` : `Back to ${slide.keyInfo}` },
      ...check,
    ],
  };
}

/** Words a chart that can't leave its key for the person who has to play from it. */
function wordForPlayer(
  { chart, notice }: { chart: ShownChart; notice: ChartNotice },
  teamKey: string,
): ViewerNotice {
  return notice.isStuck && chart.musicalKey
    ? {
        chart,
        notice: {
          ...notice,
          ...describeStuckForPlayer(chart.musicalKey, teamKey),
          actions: [{ type: "add-chart", label: `Add a chart in ${teamKey} for everyone` }],
        },
      }
    : { chart, notice };
}

/** Tells whether a notice only asks to look over chords, which can wait for anything about the key itself. */
function canWait(notice: ChartNotice): boolean {
  return !notice.wait && notice.actions.every(({ type }) => type === "check");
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
  undoKey,
}: ViewerNoticeInput): ViewerNotice | undefined {
  if (slide.isLoadingChords) {
    return undefined;
  }

  if (isOriginalShown && hasDrawnChords(slide)) {
    return { chart: slide, notice: describeOriginal(slide, teamKey) };
  }

  // A page that is fine by itself can still wait for the other page of its song.
  const others = slide.isWrongKey ? (slide.charts ?? []).filter(({ id }) => id !== slide.id) : [];
  const noticed = findNoticedChart<ShownChart>([slide as ShownChart, ...others], {
    askedKey: slide.keyInfo,
    isReading: isChangingKey(slide),
    hasLoadFailed: slide.hasLoadFailed,
    isWrongKey: slide.isWrongKey,
    isReadingPointless: !slide.unreadCharts?.length,
    ownFret: teamKey && slide.keyInfo ? getCapoFret(teamKey, slide.keyInfo) : undefined,
  });
  const found = teamKey && noticed ? wordForPlayer(noticed, teamKey) : noticed;

  if (!change) {
    const offer = offerLastKey(slide, teamKey, lastOwnKey);

    return offer && (!found || canWait(found.notice)) ? { chart: slide, notice: offer } : found;
  }

  // What to do with a capo comes first, except while the chart is on its way or can't follow.
  const capo =
    change.dropped && teamKey && (!found || canWait(found.notice))
      ? offerDroppedCapo(change.dropped, teamKey)
      : undefined;
  const rest = capo ?? found?.notice;

  return {
    chart: found?.chart ?? slide,
    notice: {
      ...rest,
      text: [change.text, rest?.text].filter(Boolean).join("\n"),
      actions: [
        ...(rest?.actions ?? []),
        ...(undoKey ? [{ type: "undo-key", label: `Back to ${undoKey} for everyone` } as const] : []),
      ],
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
};
export type { KeyChange };
