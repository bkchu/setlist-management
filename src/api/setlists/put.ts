import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateSetlistFn, updateSetlistSongFn } from "@/server/functions/setlists";
import type { Setlist, SetlistSong, SongVideo } from "@/types";
import { setlistKeys } from "./keys";

type SetlistDetails = Partial<Pick<Setlist, "name" | "date">>;
type SetlistSongChanges = Partial<Pick<SetlistSong, "key" | "notes" | "sectionOrder">> & {
  /** `null` takes the video away; a missing one stays as it is. */
  video?: SongVideo | null;
};

type UpdateSetlistVariables = { id: string; payload: SetlistDetails };
type UpdateSetlistSongVariables = {
  id: string;
  setlistSongId: string;
  changes: SetlistSongChanges;
};
type UpdateSetlistSongsVariables = {
  id: string;
  /** Builds the new song list from the newest one this device has. */
  change: (songs: SetlistSong[]) => SetlistSong[];
};

/** Saves a setlist's name and date and leaves its songs alone. */
function updateSetlistServer(id: string, payload: SetlistDetails): Promise<Setlist> {
  return updateSetlistFn({
    data: { setlistId: id, payload: { name: payload.name, date: payload.date } },
  });
}

/** Saves the given fields of one song in a setlist and nothing else. */
function updateSetlistSongServer({
  id,
  setlistSongId,
  changes,
}: UpdateSetlistSongVariables): Promise<Setlist> {
  return updateSetlistSongFn({
    data: {
      setlistId: id,
      setlistSongId,
      changes: {
        key: changes.key,
        notes: changes.notes,
        sectionOrder: changes.sectionOrder,
        video: changes.video,
      },
    },
  });
}

/** Saves a setlist's full song list; the server refuses it when `base` is no longer the newest copy. */
function updateSetlistSongsServer(base: Setlist, songs: SetlistSong[]): Promise<Setlist> {
  return updateSetlistFn({
    data: {
      setlistId: base.id,
      payload: {
        expectedUpdatedAt: base.updatedAt,
        // Each entry carries its whole song with chart files; the server only needs the entry's own fields.
        songs: songs.map((song) => ({
          id: song.id,
          songId: song.songId,
          order: song.order,
          key: song.key,
          notes: song.notes,
          sectionOrder: song.sectionOrder,
          video: song.video ?? null,
        })),
      },
    },
  });
}

/** Shared cache handling for setlist saves: keep what the server returned, and reload after a failure so a retry starts from the newest copy. */
function useSetlistSaveCache() {
  const queryClient = useQueryClient();

  return {
    onSuccess: async (updated: Setlist) => {
      // A refresh already on its way may have read the setlist before this save.
      await queryClient.cancelQueries({ queryKey: setlistKeys.detail(updated.id) });
      queryClient.setQueryData(setlistKeys.detail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: setlistKeys.lists() });
    },
    onError: (_error: Error, { id }: { id: string }) =>
      queryClient.invalidateQueries({ queryKey: setlistKeys.detail(id) }),
  };
}

/** Mutation that saves a setlist's name and date. */
function useUpdateSetlist() {
  return useMutation({
    mutationFn: ({ id, payload }: UpdateSetlistVariables) => updateSetlistServer(id, payload),
    ...useSetlistSaveCache(),
  });
}

/** Mutation that saves one song's key, notes, section order or video in a setlist. */
function useUpdateSetlistSong() {
  return useMutation({ mutationFn: updateSetlistSongServer, ...useSetlistSaveCache() });
}

/** Mutation that adds, removes or reorders a setlist's songs. */
function useUpdateSetlistSongs() {
  const queryClient = useQueryClient();

  return useMutation({
    // One at a time, so two quick taps build on each other instead of the second being refused as an old copy.
    scope: { id: "setlist-songs" },
    mutationFn: ({ id, change }: UpdateSetlistSongsVariables) => {
      const base = queryClient.getQueryData<Setlist>(setlistKeys.detail(id));

      if (!base) {
        throw new Error("Setlist is not loaded");
      }

      return updateSetlistSongsServer(base, change(base.songs));
    },
    ...useSetlistSaveCache(),
  });
}

export { useUpdateSetlist, useUpdateSetlistSong, useUpdateSetlistSongs };
export type { SetlistSongChanges };
