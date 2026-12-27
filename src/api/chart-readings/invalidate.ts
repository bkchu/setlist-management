import type { QueryClient } from "@tanstack/react-query";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { songKeys } from "@/api/songs/keys";
import { chartReadingKeys, editChordsMutationKey } from "./keys";

/** Refreshes everything that shows what a chart's chords and key are. */
async function invalidateChartReadings(
  queryClient: QueryClient,
  { isAfterEdits = false }: { isAfterEdits?: boolean } = {},
): Promise<void> {
  // Chords from before an answer is saved would ask its question again; the last answer refreshes them.
  const isEditing =
    !isAfterEdits && queryClient.isMutating({ mutationKey: editChordsMutationKey }) > 0;

  // songKeys.all also covers the signed file links, and new links would reload every chart image.
  await Promise.all([
    isEditing ? undefined : queryClient.invalidateQueries({ queryKey: chartReadingKeys.all }),
    queryClient.invalidateQueries({ queryKey: songKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: songKeys.details() }),
    invalidateSetlistSongJoins(queryClient),
  ]);
}

export { invalidateChartReadings };
