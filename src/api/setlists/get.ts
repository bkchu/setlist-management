import { useQuery } from "@tanstack/react-query";
import { getSetlistFn } from "@/server/functions/setlists";
import type { Setlist } from "@/types";
import { setlistKeys } from "./keys";

type UseGetSetlistProps = { setlistId?: string };

/** Loads one setlist with its songs in order. */
async function fetchSetlistById(id: string): Promise<Setlist> {
  const setlist = await getSetlistFn({ data: { setlistId: id } });

  if (import.meta.env.DEV) {
    const { applySetlistFixture } = await import("@/dev/break-ui/fixtures");

    return applySetlistFixture(setlist);
  }

  return setlist;
}

/** Query for one setlist, idle until an id is known. */
function useGetSetlist({ setlistId }: UseGetSetlistProps) {
  return useQuery({
    queryKey: setlistId ? setlistKeys.detail(setlistId) : setlistKeys.all,
    queryFn: () => fetchSetlistById(setlistId as string),
    enabled: Boolean(setlistId),
    staleTime: 5 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    refetchOnReconnect: false,
  });
}

export { fetchSetlistById, useGetSetlist };
export type { UseGetSetlistProps };
