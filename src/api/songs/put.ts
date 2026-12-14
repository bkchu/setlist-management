import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { updateSongFn } from "@/server/functions/songs";
import type { Song } from "@/types";
import { songKeys } from "./keys";

type UpdateSongVariables = { id: string; payload: Partial<Song> };

/** Updates a song; the server makes its stored chart files match the ones in the payload. */
function updateSongServer(id: string, payload: Partial<Song>): Promise<Song> {
  return updateSongFn({
    data: {
      songId: id,
      patch: {
        title: payload.title,
        artist: payload.artist,
        notes: payload.notes,
        files: payload.files,
        keyedFiles: payload.keyedFiles,
        defaultSectionOrder: payload.defaultSectionOrder,
      },
    },
  });
}

/** Mutation that updates a song and refreshes the song lists and the setlists that hold it. */
function useUpdateSong() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: UpdateSongVariables) => updateSongServer(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(songKeys.detail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: songKeys.lists() });
      invalidateSetlistSongJoins(queryClient);
    },
  });
}

export { updateSongServer, useUpdateSong };
export type { UpdateSongVariables };
