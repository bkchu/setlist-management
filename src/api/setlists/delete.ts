import { useMutation, useQueryClient } from "@tanstack/react-query";
import { deleteSetlistFn } from "@/server/functions/setlists";
import { setlistKeys } from "./keys";

/** Deletes a setlist and its song entries. */
async function deleteSetlistServer(id: string): Promise<void> {
  await deleteSetlistFn({ data: { setlistId: id } });
}

/** Mutation that deletes a setlist and refreshes the cached lists. */
function useDeleteSetlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: deleteSetlistServer,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: setlistKeys.lists() });
    },
  });
}

export { deleteSetlistServer, useDeleteSetlist };
