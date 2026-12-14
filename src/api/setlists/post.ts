import { useMutation, useQueryClient } from "@tanstack/react-query";
import { createSetlistFn } from "@/server/functions/setlists";
import type { Setlist } from "@/types";
import { setlistKeys } from "./keys";

type CreateSetlistPayload = {
  name: string;
  date: string;
  organizationId: string;
};

/** Creates an empty setlist in an organization. */
function createSetlistServer(payload: CreateSetlistPayload): Promise<Setlist> {
  return createSetlistFn({ data: payload });
}

/** Mutation that creates a setlist and adds it to the cached detail and lists. */
function useCreateSetlist() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: createSetlistServer,
    onSuccess: (created) => {
      queryClient.setQueryData(setlistKeys.detail(created.id), created);

      const cachedLists = queryClient.getQueriesData<Setlist[]>({
        queryKey: setlistKeys.lists(),
      });

      cachedLists.forEach(([key, current]) => {
        if (!current) {
          return;
        }

        const exists = current.some((setlist) => setlist.id === created.id);

        if (!exists) {
          queryClient.setQueryData(key, [created, ...current]);
        }
      });

      queryClient.invalidateQueries({
        queryKey: setlistKeys.lists(),
        refetchType: "all",
      });
    },
  });
}

export { createSetlistServer, useCreateSetlist };
export type { CreateSetlistPayload };
