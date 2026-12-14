import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { deleteSongFn } from "@/server/functions/songs";
import { songKeys } from "./keys";

/** Deletes a song; the server also removes its setlist entries and stored chart files. */
async function deleteSongServer(id: string): Promise<void> {
  await deleteSongFn({ data: { songId: id } });
}

/** Mutation that deletes a song and refreshes the song lists and the setlists that held it. */
function useDeleteSong() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteSongServer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: songKeys.lists() });
      invalidateSetlistSongJoins(queryClient);
    },
  });
}

export { deleteSongServer, useDeleteSong };
