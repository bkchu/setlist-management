import { createContext, useCallback, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { useDeleteSetlist } from "@/api/setlists/delete";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { useCreateSetlist } from "@/api/setlists/post";
import { useUpdateSetlist } from "@/api/setlists/put";
import type { Setlist, SetlistSong } from "@/types";
import { useAuth } from "./use-auth";

interface SetlistContextProps {
  setlists: Setlist[];
  addSetlist: (setlist: Partial<Setlist>) => Promise<Setlist>;
  updateSetlist: (id: string, setlist: Partial<Setlist>) => Promise<Setlist>;
  updateSetlistSongs: (setlistId: string, songs: SetlistSong[]) => Promise<Setlist>;
  deleteSetlist: (id: string) => Promise<void>;
  isLoading: boolean;
  error: string | null;
}

const SetlistContext = createContext<SetlistContextProps | undefined>(undefined);

/** Shares the active organization's setlists and their mutations with the tree below. */
function SetlistProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const organizationId = user?.organizationId;
  const { mutateAsync: createSetlist } = useCreateSetlist();
  const { mutateAsync: saveSetlist } = useUpdateSetlist();
  const { mutateAsync: removeSetlist } = useDeleteSetlist();
  const setlistsQuery = useGetSetlistsByOrganization(organizationId);

  const addSetlist = useCallback(
    async (setlist: Partial<Setlist>): Promise<Setlist> => {
      if (!organizationId) {
        throw new Error("User not authenticated or no organization");
      }

      if (!setlist.name) {
        throw new Error("Setlist name is required");
      }

      if (!setlist.date) {
        throw new Error("Setlist date is required");
      }

      return createSetlist({ name: setlist.name, date: setlist.date, organizationId });
    },
    [organizationId, createSetlist],
  );

  const updateSetlist = useCallback(
    (id: string, setlist: Partial<Setlist>) => saveSetlist({ id, payload: setlist }),
    [saveSetlist],
  );

  const updateSetlistSongs = useCallback(
    (setlistId: string, songs: SetlistSong[]) => saveSetlist({ id: setlistId, payload: { songs } }),
    [saveSetlist],
  );

  const deleteSetlist = useCallback((id: string) => removeSetlist(id), [removeSetlist]);

  const contextValue = useMemo<SetlistContextProps>(
    () => ({
      setlists: setlistsQuery.data ?? [],
      addSetlist,
      updateSetlist,
      updateSetlistSongs,
      deleteSetlist,
      isLoading: setlistsQuery.isLoading,
      error: setlistsQuery.error?.message ?? null,
    }),
    [
      setlistsQuery.data,
      setlistsQuery.isLoading,
      setlistsQuery.error,
      addSetlist,
      updateSetlist,
      updateSetlistSongs,
      deleteSetlist,
    ],
  );

  return <SetlistContext.Provider value={contextValue}>{children}</SetlistContext.Provider>;
}

/** Reads the setlist context; throws outside a `SetlistProvider`. */
function useSetlists() {
  const context = useContext(SetlistContext);

  if (context === undefined) {
    throw new Error("useSetlists must be used within a SetlistProvider");
  }

  return context;
}

// eslint-disable-next-line react-refresh/only-export-components
export { SetlistProvider, useSetlists };
