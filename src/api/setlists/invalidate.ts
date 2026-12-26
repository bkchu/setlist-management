import type { QueryClient } from "@tanstack/react-query";
import { setlistKeys } from "./keys";

function invalidateSetlistSongJoins(queryClient: QueryClient) {
  // Setlists off screen are fetched too, so the next one opened does not first show the song as it was.
  return queryClient.invalidateQueries({
    queryKey: setlistKeys.all,
    refetchType: "all",
  });
}

export { invalidateSetlistSongJoins };
