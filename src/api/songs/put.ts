import { useMutation, useQueryClient } from "@tanstack/react-query";
import { readUploadedCharts } from "@/api/chart-readings/read";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { updateSongFn } from "@/server/functions/songs";
import type { Song, SongFile, SongVideoChange } from "@/types";
import { songKeys } from "./keys";

type SongFileChanges = {
  /** The key is left out for a new chart; reading its chords finds it. */
  addFiles?: Array<{ musicalKey?: string; file: SongFile }>;
  removeFilePaths?: string[];
};
type SongChanges = Partial<Pick<Song, "title" | "artist" | "notes" | "defaultSectionOrder">> &
  SongFileChanges & { videoChange?: SongVideoChange };
type UpdateSongVariables = { id: string; payload: SongChanges };

/** Saves the given fields of a song and adds or removes the named chart files, leaving everything else alone. */
function updateSongServer(id: string, payload: SongChanges): Promise<Song> {
  return updateSongFn({
    data: {
      songId: id,
      patch: {
        title: payload.title,
        artist: payload.artist,
        notes: payload.notes,
        defaultSectionOrder: payload.defaultSectionOrder,
        addFiles: payload.addFiles,
        removeFilePaths: payload.removeFilePaths,
        videoChange: payload.videoChange,
      },
    },
  });
}

/** Mutation that updates a song and refreshes the song lists and the setlists that hold it. */
function useUpdateSong() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: UpdateSongVariables) => updateSongServer(id, payload),
    onSuccess: async (updated, { payload }) => {
      // A refresh already on its way may have read the song before this save.
      await queryClient.cancelQueries({ queryKey: songKeys.detail(updated.id) });
      queryClient.setQueryData(songKeys.detail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: songKeys.lists() });
      invalidateSetlistSongJoins(queryClient);
      readUploadedCharts(
        queryClient,
        updated,
        (payload.addFiles ?? []).map(({ file }) => file.path),
      );
    },
    onError: async (_error, { id, payload }) => {
      if (payload.videoChange) {
        // The next try has to start from the video someone else gave the song.
        await queryClient.invalidateQueries({ queryKey: songKeys.detail(id) });
      }
    },
  });
}

export { useUpdateSong };
export type { SongChanges, SongFileChanges };
