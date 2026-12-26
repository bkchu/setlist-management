import { useMutation, useQueryClient } from "@tanstack/react-query";
import { editChartChordsFn, setChartKeyFn } from "@/server/functions/chart-readings";
import { isChord } from "@/lib/chords/chord";
import type { ChartChord, ChartChordEdit, ChartReading } from "@/types/chart-reading";
import { invalidateChartReadings } from "./invalidate";
import { chartReadingKeys } from "./keys";

type EditChartChordsVariables = { songFileId: string; edits: ChartChordEdit[] };
type SetChartKeyVariables = { songFileId: string; musicalKey: string };

/** Applies fixes to the chords already on screen; an added chord waits for the server, which picks its colors. */
function applyEdits(chords: ChartChord[], edits: ChartChordEdit[]): ChartChord[] {
  return edits.reduce((current, edit) => {
    switch (edit.type) {
      case "remove": {
        return current.filter((chord) => chord.id !== edit.id);
      }
      case "confirm": {
        return current.map((chord) =>
          chord.id === edit.id && isChord(chord.chord) ? { ...chord, isSure: true } : chord,
        );
      }
      case "rename": {
        return current.map((chord) =>
          chord.id === edit.id
            ? { ...chord, chord: edit.chord, isSure: true, isEdited: true }
            : chord,
        );
      }
      default: {
        return current;
      }
    }
  }, chords);
}

/** Mutation that saves fixes to a chart's chords, for every key. */
function useEditChartChords() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: EditChartChordsVariables) => editChartChordsFn({ data: variables }),
    // Checking 20 chords in a row would drag if each answer waited for a round trip.
    onMutate: ({ songFileId, edits }) => {
      queryClient.setQueriesData<ChartReading[]>(
        { queryKey: chartReadingKeys.lists() },
        (readings) =>
          readings?.map((reading) =>
            reading.songFileId === songFileId
              ? {
                  ...reading,
                  pages: reading.pages.map((page) => ({
                    ...page,
                    chords: applyEdits(page.chords, edits),
                  })),
                }
              : reading,
          ),
      );
    },
    onSettled: () => void invalidateChartReadings(queryClient),
  });
}

/** Mutation that saves the key a chart is written in. */
function useSetChartKey() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (variables: SetChartKeyVariables) => setChartKeyFn({ data: variables }),
    onSettled: () => void invalidateChartReadings(queryClient),
  });
}

export { useEditChartChords, useSetChartKey };
export type { EditChartChordsVariables, SetChartKeyVariables };
