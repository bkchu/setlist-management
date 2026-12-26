import { useMutation, useQueryClient } from "@tanstack/react-query";
import { readUploadedCharts } from "@/api/chart-readings/read";
import { listCharts } from "@/lib/chords/chart-key";
import { createSongFn } from "@/server/functions/songs";
import type { Song } from "@/types";
import { songKeys } from "./keys";

type CreateSongPayload = {
  title: string;
  artist?: string;
  notes?: string;
  files?: Song["files"];
  keyedFiles?: Song["keyedFiles"];
  defaultSectionOrder?: Song["defaultSectionOrder"];
  organizationId: string;
};

/** Creates a song with its uploaded chart files. */
function createSongServer(payload: CreateSongPayload): Promise<Song> {
  return createSongFn({ data: payload });
}

/** Mutation that creates a song, caches it and refreshes the song lists. */
function useCreateSong() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createSongServer,
    onSuccess: (created) => {
      queryClient.setQueryData(songKeys.detail(created.id), created);
      queryClient.invalidateQueries({ queryKey: songKeys.lists() });
      readUploadedCharts(
        queryClient,
        created,
        listCharts(created).map((file) => file.path),
      );
    },
  });
}

export { createSongServer, useCreateSong };
export type { CreateSongPayload };
