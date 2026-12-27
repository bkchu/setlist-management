import { useIsMutating, useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { editChartChordsFn, setChartKeyFn } from "@/server/functions/chart-readings";
import { isChord } from "@/lib/chords/chord";
import { listUndoEdits, putChordBack } from "@/lib/chords/put-chord-back";
import type { ChartChord, ChartChordEdit, ChartPageChords, ChartReading } from "@/types/chart-reading";
import { invalidateChartReadings } from "./invalidate";
import { chartReadingKeys, editChordsMutationKey } from "./keys";

type EditChartChordsVariables = { songFileId: string; edits: ChartChordEdit[] };
type SetChartKeyVariables = {
  songFileId: string;
  musicalKey: string;
  /** The person knows the page's chords look like another key. */
  isOverruling?: boolean;
};

/** Applies fixes to the chords already on screen; an added chord waits for the server, which picks its colors. */
function applyEdits({ page, chords }: ChartPageChords, edits: ChartChordEdit[]): ChartChord[] {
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
      case "restore": {
        return edit.page === page ? putChordBack(current, edit) : current;
      }
      default: {
        return current;
      }
    }
  }, chords);
}

/** Shows fixes to a chart's chords on this device, and returns what takes them back. */
function showEdits(
  queryClient: QueryClient,
  { songFileId, edits }: EditChartChordsVariables,
): ChartChordEdit[] {
  let undoEdits: ChartChordEdit[] = [];

  queryClient.setQueriesData<ChartReading[]>({ queryKey: chartReadingKeys.lists() }, (readings) =>
    readings?.map((reading) => {
      if (reading.songFileId !== songFileId) {
        return reading;
      }

      const listed = listUndoEdits(reading.pages, edits);

      // A list from before the chart was read has no chords to put back.
      undoEdits = listed.length > 0 ? listed : undoEdits;

      return {
        ...reading,
        pages: reading.pages.map((page) => ({ ...page, chords: applyEdits(page, edits) })),
      };
    }),
  );

  return undoEdits;
}

/** Mutation that saves fixes to a chart's chords, for every key. */
function useEditChartChords() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationKey: editChordsMutationKey,
    // One after the other, so an answer that is taken back at once never reaches the server before the answer.
    scope: { id: editChordsMutationKey.join() },
    mutationFn: (variables: EditChartChordsVariables) => editChartChordsFn({ data: variables }),
    // Checking 20 chords in a row would drag if each answer waited for a round trip.
    onMutate: async (variables) => {
      // Chords that were already on their way are from before this answer, and would ask it again.
      await queryClient.cancelQueries({ queryKey: chartReadingKeys.lists() });

      return { undoEdits: showEdits(queryClient, variables) };
    },
    onError: (_error, { songFileId }, context) => {
      showEdits(queryClient, { songFileId, edits: context?.undoEdits ?? [] });
    },
    onSettled: () => {
      // News from before the next answer is saved would bring its question back for a moment.
      if (queryClient.isMutating({ mutationKey: editChordsMutationKey }) === 1) {
        void invalidateChartReadings(queryClient, { isAfterEdits: true });
      }
    },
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

/** Counts the chord fixes that are not saved yet; without a connection they wait. */
function usePendingChordEdits(): number {
  return useIsMutating({ mutationKey: editChordsMutationKey });
}

export { useEditChartChords, usePendingChordEdits, useSetChartKey };
export type { EditChartChordsVariables, SetChartKeyVariables };
