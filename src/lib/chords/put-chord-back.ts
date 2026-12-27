import type { ChartChord, ChartChordEdit, ChartPageChords } from "@/types/chart-reading";

type RestoreEdit = Extract<ChartChordEdit, { type: "restore" }>;

/** Puts a chord back in a page's list the way it was, unless someone else changed it after the answer that is taken back. */
function putChordBack(
  chords: ChartChord[],
  { chord: restored, left }: Pick<RestoreEdit, "chord" | "left">,
): ChartChord[] {
  const current = chords.find(({ id }) => id === restored.id);

  if (!current) {
    return left ? chords : [...chords, restored];
  }

  return current.chord === left?.chord && current.isSure === left.isSure
    ? chords.map((chord) => (chord.id === restored.id ? restored : chord))
    : chords;
}

/** Lists what puts every chord the given fixes change back the way it is now. */
function listUndoEdits(pages: ChartPageChords[], edits: ChartChordEdit[]): RestoreEdit[] {
  return pages.flatMap(({ page, chords }) =>
    chords.flatMap((chord): RestoreEdit[] => {
      const edit = edits.find((candidate) => "id" in candidate && candidate.id === chord.id);

      if (!edit) {
        return [];
      }

      return [
        {
          type: "restore",
          page,
          chord,
          left:
            edit.type === "remove"
              ? undefined
              : { chord: edit.type === "rename" ? edit.chord.trim() : chord.chord, isSure: true },
        },
      ];
    }),
  );
}

export { listUndoEdits, putChordBack };
export type { RestoreEdit };
