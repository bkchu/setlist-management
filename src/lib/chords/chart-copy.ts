import type { SongFile } from "@/types";
import { getCapoFret, isSameKey } from "./chord";

/** Says why a chart can't be shown in another key and what to do about it; on the song page itself it does not point there. */
function describeFixedKey(
  file: Pick<SongFile, "reading"> | undefined,
  place: "song" | "elsewhere" = "elsewhere",
): string {
  const isSongPage = place === "song";

  switch (file?.reading?.status) {
    case "sheet_music": {
      return "This is sheet music, so its key can't be changed.";
    }
    case "no_chords": {
      return "No chords were found on this chart, so its key can't be changed.";
    }
    case "review": {
      return isSongPage
        ? "Check this chart first, then it can be shown in any key."
        : "This chart has to be checked first. Open the song to check it.";
    }
    case "reading": {
      return "The chords on this chart are being read. Try again in a minute.";
    }
    case "failed": {
      return `The chords on this chart couldn't be read.${isSongPage ? "" : " Open the song to try again."}`;
    }
    default: {
      return isSongPage
        ? "Read this chart's chords to show it in any key."
        : "The chords on this chart haven't been read yet. Open the song to read them.";
    }
  }
}

/** Says how a person's own key differs from the team's, with the capo that makes the two sound the same. */
function describeOwnKey(teamKey: string, viewedKey: string): string {
  const fret = getCapoFret(teamKey, viewedKey);

  return `Team key ${teamKey}. You're viewing ${viewedKey}${fret ? ` (capo ${fret})` : ""}.`;
}

/** Says that a chart is not in the key that was asked for. */
function describeWrongKey(key: string, writtenKey: string | undefined): string {
  return writtenKey
    ? `This chart is in ${writtenKey}, not ${key}.`
    : `This chart may not be in ${key}.`;
}

/** Says that a chart is about to change to the key that was asked for. */
function describeReadingForKey(key: string): string {
  return `Changing to ${key}. This takes about 15 seconds.`;
}

/** Says that the team's key changed, or returns undefined when it is the same key under another name. */
function describeKeyChange(oldKey: string, newKey: string): string | undefined {
  return isSameKey(oldKey, newKey) ? undefined : `Key changed, ${oldKey} to ${newKey}`;
}

export {
  describeFixedKey,
  describeKeyChange,
  describeOwnKey,
  describeReadingForKey,
  describeWrongKey,
};
