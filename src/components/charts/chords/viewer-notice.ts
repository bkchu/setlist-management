import { isMovable, isReadingStatus } from "@/lib/chords/chart-key";
import { describeStuckForPlayer, findNoticedChart } from "@/lib/chords/chart-notice";
import type { ChartNotice } from "@/lib/chords/chart-notice";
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
        text: `Last time you used a capo and ${lastOwnKey} shapes.`,
        actions: [
          { type: "keep-own-key", label: `Use capo ${fret}`, key: lastOwnKey },
          { type: "keep-team-key", label: "No capo" },
        ],
      }
    : undefined;
}

/** Tells someone that the team's new key took their capo off, and offers the one that fits now. */
function offerDroppedCapo({ fret, shapeKey, keepsShapes }: DroppedCapo): ChartNotice {
  if (!fret) {
    return {
      text: `You can play ${shapeKey} shapes without your capo now.`,
      actions: [{ type: "keep-team-key", label: "OK" }],
    };
  }

  return {
    text: `Your capo is off. Capo ${fret} ${keepsShapes ? "keeps your" : "gives you"} ${shapeKey} shapes.`,
    actions: [
      { type: "keep-own-key", label: `Use capo ${fret}`, key: shapeKey },
      { type: "keep-team-key", label: "No capo" },
    ],
  };
}

/** Names the chart as it was uploaded, and the way back to what this person had on screen. */
function describeOriginal(slide: SlideItem, teamKey: string | undefined): ChartNotice {
  if (!isMoved(slide)) {
    return {
      text: "This is the original, without the fixed chords.",
      actions: [{ type: "hide-original", label: "Show fixed chords" }],
    };
  }

  const fret = teamKey && slide.keyInfo ? getCapoFret(teamKey, slide.keyInfo) : undefined;

  return {
    text: `This is the original chart, in ${slide.musicalKey}.`,
    actions: [
      { type: "hide-original", label: fret ? `Back to capo ${fret}` : `Back to ${slide.keyInfo}` },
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
          text: describeStuckForPlayer(chart.musicalKey, teamKey),
          actions: [{ type: "add-chart", label: `Add a chart in ${teamKey}` }],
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
    change.dropped && (!found || canWait(found.notice))
      ? offerDroppedCapo(change.dropped)
      : undefined;
  const rest = capo ?? found?.notice;

  return {
    chart: found?.chart ?? slide,
    notice: {
      ...rest,
      text: [change.text, rest?.text].filter(Boolean).join(" "),
      actions: rest?.actions ?? [],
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
