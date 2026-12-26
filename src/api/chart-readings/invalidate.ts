import type { QueryClient } from "@tanstack/react-query";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { songKeys } from "@/api/songs/keys";
import { chartReadingKeys } from "./keys";

/** Refreshes everything that shows what a chart's chords and key are. */
async function invalidateChartReadings(queryClient: QueryClient): Promise<void> {
  // songKeys.all also covers the signed file links, and new links would reload every chart image.
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: chartReadingKeys.all }),
    queryClient.invalidateQueries({ queryKey: songKeys.lists() }),
    queryClient.invalidateQueries({ queryKey: songKeys.details() }),
    invalidateSetlistSongJoins(queryClient),
  ]);
}

export { invalidateChartReadings };
