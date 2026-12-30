import React, { createContext, useContext, useCallback, useMemo } from "react";
import { Song } from "@/types";
import { useAuth } from "./use-auth";
import { useGetSongsByOrganization } from "@/api/songs/list";
import { useQueryClient } from "@tanstack/react-query";
import { songKeys } from "@/api/songs/keys";
import { invalidateSetlistSongJoins } from "@/api/setlists/invalidate";
import { useCreateSong } from "@/api/songs/post";
import { useUpdateSong } from "@/api/songs/put";
import type { SongChanges } from "@/api/songs/put";
import { deleteSongServer } from "@/api/songs/delete";

interface SongContextProps {
  songs: Song[];
  addSong: (song: Partial<Song>) => Promise<Song>;
  updateSong: (id: string, changes: SongChanges) => Promise<Song>;
  deleteSong: (id: string) => Promise<void>;
  isLoading: boolean;
  /** The list is here; without it, no songs may also mean that it is on its way or could not be loaded. */
  hasLoaded: boolean;
  error: string | null;
}

const SongContext = createContext<SongContextProps | undefined>(undefined);

export function SongProvider({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const {
    data: songsData,
    isLoading: songsLoading,
    error: songsError,
  } = useGetSongsByOrganization(user?.organizationId);
  const queryClient = useQueryClient();
  const { mutateAsync: saveSong } = useUpdateSong();
  const { mutateAsync: createSong } = useCreateSong();
  const songs = useMemo(() => songsData ?? [], [songsData]);
  const error = songsError
    ? (songsError as unknown as Error)?.message ?? "Failed to load songs"
    : null;
  const isLoading = songsLoading;
  const hasLoaded = songsData !== undefined;

  const addSong = useCallback(
    async (songData: Partial<Song>): Promise<Song> => {
      if (!user?.organizationId)
        throw new Error("User not authenticated or no organization");
      if (!songData.title) {
        throw new Error("Song title is required");
      }

      return createSong({
        title: songData.title,
        artist: songData.artist,
        notes: songData.notes,
        files: songData.files,
        keyedFiles: songData.keyedFiles,
        organizationId: user.organizationId,
      });
    },
    [user?.organizationId, createSong]
  );

  const updateSong = useCallback(
    async (id: string, changes: SongChanges): Promise<Song> => {
      if (!user?.organizationId)
        throw new Error("User not authenticated or no organization");
      if (changes.title === "") {
        throw new Error("Song title is required");
      }

      return saveSong({ id, payload: changes });
    },
    [user?.organizationId, saveSong]
  );

  const deleteSong = useCallback(
    async (id: string): Promise<void> => {
      if (!user?.organizationId)
        throw new Error("User not authenticated or no organization");
      await deleteSongServer(id);
      queryClient.invalidateQueries({ queryKey: songKeys.lists() });
      invalidateSetlistSongJoins(queryClient);
    },
    [user?.organizationId, queryClient]
  );

  // Memoize context value to prevent unnecessary re-renders
  const contextValue = useMemo<SongContextProps>(
    () => ({
      songs,
      addSong,
      updateSong,
      deleteSong,
      isLoading,
      hasLoaded,
      error,
    }),
    [songs, addSong, updateSong, deleteSong, isLoading, hasLoaded, error]
  );

  return (
    <SongContext.Provider value={contextValue}>{children}</SongContext.Provider>
  );
}

export function useSongs() {
  const context = useContext(SongContext);
  if (context === undefined) {
    throw new Error("useSongs must be used within a SongProvider");
  }
  return context;
}
