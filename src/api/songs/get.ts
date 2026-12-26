import { useQuery } from "@tanstack/react-query";
import { refreshOnReturn } from "@/api/refresh-on-return";
import { signSongFilePath } from "@/lib/storage";
import { getSongFn } from "@/server/functions/songs";
import type { Song } from "@/types";
import { songKeys } from "./keys";

type UseGetSongProps = { songId?: string };

/** Loads one song with its chart files and key history. */
async function fetchSongById(id: string): Promise<Song> {
  const song = await getSongFn({ data: { songId: id } });

  if (import.meta.env.DEV) {
    const { applySongFixture } = await import("@/dev/break-ui/fixtures");

    return applySongFixture(song);
  }

  return song;
}

/** Query for one song, idle until an id is known. */
function useGetSong({ songId }: UseGetSongProps) {
  return useQuery({
    queryKey: songId ? songKeys.detail(songId) : songKeys.all,
    queryFn: () => fetchSongById(songId as string),
    enabled: Boolean(songId),
    ...refreshOnReturn,
    gcTime: 30 * 60 * 1000,
    retry: 2,
  });
}

/** Query for one chart file's signed URL; pass `version` (the file's updatedAt) so a replaced file gets a fresh URL. */
function useGetSignedSongFileUrl({
  path,
  version,
  expiresIn = 3600,
}: {
  path?: string;
  version?: string | number;
  expiresIn?: number;
}) {
  const staleTime = Math.max(0, Math.min(expiresIn * 1000 - 30_000, 5 * 60 * 1000));

  return useQuery({
    queryKey: path ? songKeys.fileUrl(path, version) : songKeys.fileUrl("", version),
    queryFn: async () => {
      const url = await signSongFilePath(path as string, expiresIn);

      return { url, expiresAt: Date.now() + expiresIn * 1000 } as const;
    },
    enabled: Boolean(path),
    staleTime,
    // Entries outlive the URL so a refetch reuses the query instead of starting cold; a version change replaces them.
    gcTime: 24 * 60 * 60 * 1000,
    refetchOnWindowFocus: false,
    retry: 1,
  });
}

export { fetchSongById, useGetSignedSongFileUrl, useGetSong };
export type { UseGetSongProps };
