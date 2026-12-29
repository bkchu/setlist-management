import { useMutation, useQueryClient } from "@tanstack/react-query";
import type { QueryClient } from "@tanstack/react-query";
import { updateSetlistFn, updateSetlistSongFn } from "@/server/functions/setlists";
import { songKeys } from "@/api/songs/keys";
import type { Setlist, SetlistSong, SetlistVideoChange, Song } from "@/types";
import { invalidateSetlistSongJoins } from "./invalidate";
import { setlistKeys } from "./keys";

type SetlistDetails = Partial<Pick<Setlist, "name" | "date">>;
type SetlistSongChanges = Partial<Pick<SetlistSong, "key" | "notes" | "sectionOrder">> & {
  videoChange?: SetlistVideoChange;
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
  /** What to do with the video of a song this save adds. */
  added?: { setlistSongId: string; videoChange?: SetlistVideoChange };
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
        videoChange: changes.videoChange,
      },
    },
  });
}

/** Saves a setlist's full song list; the server refuses it when `base` is no longer the newest copy. */
function updateSetlistSongsServer(
  base: Setlist,
  songs: SetlistSong[],
  added: UpdateSetlistSongsVariables["added"],
): Promise<Setlist> {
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
          videoChange: song.id === added?.setlistSongId ? added.videoChange : undefined,
        })),
      },
    },
  });
}

/** Puts the video each song has after a save into the song lists, so a dialog opened right away starts from the new one. */
function copyVideosToSongs(queryClient: QueryClient, { songs }: Setlist) {
  const saved = new Map(songs.map(({ songId, song }) => [songId, song]));

  queryClient.setQueriesData<Song[]>({ queryKey: songKeys.lists() }, (list) =>
    list?.map((song) => {
      const { video } = saved.get(song.id) ?? song;

      return { ...song, video };
    }),
  );
}

/** Refreshes everything that shows a song's video, which can be any setlist and the song's own page. */
function refreshSongVideos(queryClient: QueryClient) {
  queryClient.invalidateQueries({ queryKey: songKeys.lists() });
  queryClient.invalidateQueries({ queryKey: songKeys.details() });
  invalidateSetlistSongJoins(queryClient);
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
  const queryClient = useQueryClient();
  const { onSuccess, onError } = useSetlistSaveCache();

  return useMutation({
    mutationFn: updateSetlistSongServer,
    onSuccess: async (updated, { changes }) => {
      await onSuccess(updated);

      if (changes.videoChange) {
        copyVideosToSongs(queryClient, updated);
        refreshSongVideos(queryClient);
      }
    },
    onError: async (error, variables) => {
      await Promise.all([
        onError(error, variables),
        // The next try has to start from the video someone else gave the song.
        variables.changes.videoChange &&
          queryClient.invalidateQueries({ queryKey: songKeys.lists() }),
      ]);
    },
  });
}

/** Mutation that adds, removes or reorders a setlist's songs. */
function useUpdateSetlistSongs() {
  const queryClient = useQueryClient();
  const { onSuccess, onError } = useSetlistSaveCache();

  return useMutation({
    // One at a time, so two quick taps build on each other instead of the second being refused as an old copy.
    scope: { id: "setlist-songs" },
    mutationFn: ({ id, change, added }: UpdateSetlistSongsVariables) => {
      const base = queryClient.getQueryData<Setlist>(setlistKeys.detail(id));

      if (!base) {
        throw new Error("Setlist is not loaded");
      }

      return updateSetlistSongsServer(base, change(base.songs), added);
    },
    onSuccess: async (updated, { added }) => {
      await onSuccess(updated);

      if (added?.videoChange) {
        copyVideosToSongs(queryClient, updated);
        refreshSongVideos(queryClient);
      }
    },
    onError: async (error, variables) => {
      await Promise.all([
        onError(error, variables),
        variables.added?.videoChange &&
          queryClient.invalidateQueries({ queryKey: songKeys.lists() }),
      ]);
    },
  });
}

export { useUpdateSetlist, useUpdateSetlistSong, useUpdateSetlistSongs };
export type { SetlistSongChanges };
