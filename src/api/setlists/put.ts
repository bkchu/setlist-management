import { useMutation, useQueryClient } from "@tanstack/react-query";
import { updateSetlistFn } from "@/server/functions/setlists";
import type { Setlist, SetlistSong } from "@/types";
import { setlistKeys } from "./keys";

type UpdateSetlistPayload = Partial<Pick<Setlist, "name" | "date">> & {
  songs?: SetlistSong[];
};

type UpdateSetlistVariables = {
  id: string;
  payload: UpdateSetlistPayload;
};

/** Saves a setlist's name, date and full song list in one server call. */
function updateSetlistServer(id: string, payload: UpdateSetlistPayload): Promise<Setlist> {
  return updateSetlistFn({
    data: {
      setlistId: id,
      payload: {
        name: payload.name,
        date: payload.date,
        // Each entry carries its whole song with chart files; the server only needs the entry's own fields.
        songs: payload.songs?.map((song) => ({
          id: song.id,
          songId: song.songId,
          order: song.order,
          key: song.key,
          notes: song.notes,
          sectionOrder: song.sectionOrder,
        })),
      },
    },
  });
}

/** Mutation that saves a setlist and refreshes the cached detail and lists. */
function useUpdateSetlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: UpdateSetlistVariables) => updateSetlistServer(id, payload),
    onSuccess: (updated) => {
      queryClient.setQueryData(setlistKeys.detail(updated.id), updated);
      queryClient.invalidateQueries({ queryKey: setlistKeys.lists() });
    },
  });
}

export { updateSetlistServer, useUpdateSetlist };
export type { UpdateSetlistPayload, UpdateSetlistVariables };
