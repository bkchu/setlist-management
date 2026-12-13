import type { QueryClient } from "@tanstack/react-query";
import { setlistKeys } from "./keys";

function invalidateSetlistSongJoins(queryClient: QueryClient) {
  // Setlist queries set refetchOnMount: false, so an active-only refetch leaves unmounted ones stale.
  return queryClient.invalidateQueries({
    queryKey: setlistKeys.all,
    refetchType: "all",
  });
}

export { invalidateSetlistSongJoins };
