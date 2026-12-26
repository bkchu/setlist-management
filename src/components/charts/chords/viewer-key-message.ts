import {
  describeFixedKey,
  describeOwnKey,
  describeReadingForKey,
  describeWrongKey,
} from "@/lib/chords/chart-copy";
import type { SlideItem } from "@/types";

type KeyMessage = {
  text: string;
  action?: "hide-original" | "drop-own-key" | "read";
  actionLabel?: string;
};
type KeyMessageInput = {
  slide: SlideItem;
  teamKey?: string;
  isOriginalShown: boolean;
  /** Words that the team's key changed since this person last looked. */
  changeNotice?: string;
};

/** Tells whether a slide's chords are drawn in another key than the one on the page. */
function isMoved(slide: SlideItem): boolean {
  return Boolean(slide.shift && slide.chordPages);
}

/** Tells whether anything is drawn over a slide's page, so there is an original to go back to. */
function hasDrawnChords(slide: SlideItem): boolean {
  return (
    isMoved(slide) ||
    Boolean(slide.chordPages?.some((page) => page.chords.some((chord) => chord.isEdited)))
  );
}

/** Words what a musician has to know about the key on screen, or returns undefined when it is the team's key and nothing changed. */
function getKeyMessage({
  slide,
  teamKey,
  isOriginalShown,
  changeNotice,
}: KeyMessageInput): KeyMessage | undefined {
  const viewedKey = slide.keyInfo ?? "";
  const isOwnKey = Boolean(teamKey && viewedKey && teamKey !== viewedKey);
  const goBack = isOwnKey
    ? ({ action: "drop-own-key", actionLabel: `Back to ${teamKey}` } as const)
    : undefined;
  const teamPrefix = isOwnKey ? `Team key ${teamKey}. ` : "";

  if (slide.isLoadingChords) {
    return undefined;
  }

  if (isOriginalShown && isMoved(slide)) {
    return {
      text: `${teamPrefix}Shown as uploaded, in ${slide.musicalKey}.`,
      action: "hide-original",
      actionLabel: `Show in ${viewedKey}`,
    };
  }

  if (slide.isWrongKey && slide.isReadingChords) {
    return { text: describeReadingForKey(viewedKey) };
  }

  if (slide.isWrongKey && slide.canReadChords) {
    return {
      text: teamPrefix + describeWrongKey(viewedKey, slide.musicalKey),
      action: "read",
      actionLabel: `Show in ${viewedKey}`,
    };
  }

  if (slide.isWrongKey && slide.reading?.status === "review") {
    return {
      text: `${teamPrefix}${describeWrongKey(viewedKey, slide.musicalKey)} ${describeFixedKey(slide)}`,
      ...goBack,
    };
  }

  if (slide.isWrongKey || (slide.shift && !slide.chordPages)) {
    return { text: teamPrefix + describeWrongKey(viewedKey, slide.musicalKey), ...goBack };
  }

  if (isOwnKey && teamKey) {
    return { text: describeOwnKey(teamKey, viewedKey), ...goBack };
  }

  return changeNotice ? { text: changeNotice } : undefined;
}

export { getKeyMessage, hasDrawnChords, isMoved };
