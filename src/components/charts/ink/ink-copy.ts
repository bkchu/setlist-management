const keyList = new Intl.ListFormat("en", { type: "conjunction" });

/** Counts a thing in words a reader expects, such as "1 setlist" or "2 setlists". */
function countOf(count: number, singular: string): string {
  return `${count} ${singular}${count === 1 ? "" : "s"}`;
}

/** Writes the sentence that tells someone deleting a file that its markings go with it, or nothing when it has none. */
function describeInkLoss(summary: { strokeCount: number; setlistCount: number } | undefined): string | undefined {
  if (!summary || summary.strokeCount === 0) {
    return undefined;
  }

  const sets =
    summary.setlistCount > 0 ? `, including some for ${countOf(summary.setlistCount, "setlist")}` : "";

  return `It has markings${sets}. They'll be deleted too.`;
}

/** Writes the line that points at this set's markings on other charts of the same song, naming their keys when they have one. */
function describeSetInkElsewhere(musicalKeys: Array<string | null>): string | undefined {
  if (musicalKeys.length === 0) {
    return undefined;
  }

  const named = [...new Set(musicalKeys.filter((key): key is string => Boolean(key)))];

  return named.length > 0
    ? `This set's markings are on the ${keyList.format(named)} ${named.length === 1 ? "chart" : "charts"}`
    : "This set's markings are on another chart";
}

export { describeInkLoss, describeSetInkElsewhere };
