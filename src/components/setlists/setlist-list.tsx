import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Plus } from "lucide-react";
import { ListSearchBar } from "@/components/list-search/list-search-bar";
import { NoMatchRow } from "@/components/list-search/no-match-row";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useListSearch } from "@/hooks/use-list-search";
import { searchSetlists } from "@/lib/setlist-search";
import type { Setlist } from "@/types";
import { SetlistForm } from "./setlist-form";
import { SetlistRows } from "./setlist-rows";

interface SetlistListProps {
  setlists: Setlist[];
  isLoading?: boolean;
  onAddSetlist: (setlist: Partial<Setlist>) => void;
  onEditSetlist: (id: string, setlist: Partial<Setlist>) => void;
  onDeleteSetlist: (id: string) => void;
}

export function SetlistList({
  setlists,
  isLoading = false,
  onAddSetlist,
  onEditSetlist,
  onDeleteSetlist,
}: SetlistListProps) {
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingSetlist, setEditingSetlist] = useState<Setlist | null>(null);
  const [deletingSetlist, setDeletingSetlist] = useState<Setlist | null>(null);
  const [newSetlistName, setNewSetlistName] = useState("");

  const shouldOpenNew = useLocation({
    select: (location) => Boolean(location.state.openNew),
  });
  const navigate = useNavigate();

  useEffect(() => {
    if (!shouldOpenNew) {
      return;
    }

    setEditingSetlist(null);
    setNewSetlistName("");
    setIsFormOpen(true);
    navigate({ to: ".", search: true, replace: true });
  }, [shouldOpenNew, navigate]);

  const sortedSetlists = useMemo(() => {
    return [...setlists].sort((setlistA, setlistB) => {
      const dateA = new Date(setlistA.date).getTime();
      const dateB = new Date(setlistB.date).getTime();
      return dateB - dateA;
    });
  }, [setlists]);

  const search = useListSearch();
  const { shownQuery } = search;
  const {
    entries: shownSetlists,
    isClosestOnly,
    foundByDateIds,
  } = useMemo(
    () => searchSetlists(sortedSetlists, shownQuery),
    [sortedSetlists, shownQuery]
  );

  const handleAddSubmit = async (setlistData: Partial<Setlist>) => {
    await Promise.resolve(onAddSetlist(setlistData));
    setIsFormOpen(false);
    setEditingSetlist(null);
  };

  const handleEditSubmit = async (setlistData: Partial<Setlist>) => {
    if (editingSetlist) {
      await Promise.resolve(onEditSetlist(editingSetlist.id, setlistData));
      setIsFormOpen(false);
      setEditingSetlist(null);
    }
  };

  const handleConfirmDelete = () => {
    if (deletingSetlist) {
      onDeleteSetlist(deletingSetlist.id);
    }

    setDeletingSetlist(null);
  };

  const handleAddSearched = () => {
    setNewSetlistName(shownQuery);
    setIsFormOpen(true);
  };

  const handleCloseForm = () => {
    setIsFormOpen(false);
    setEditingSetlist(null);
  };

  const hasNoSetlists = !isLoading && setlists.length === 0;

  return (
    <div>
      {hasNoSetlists ? null : (
        <ListSearchBar
          search={search}
          noun="setlists"
          totalCount={setlists.length}
          matchCount={isClosestOnly ? 0 : shownSetlists.length}
          isLoading={isLoading}
        />
      )}

      {isLoading ? (
        <ul>
          {Array.from({ length: 6 }).map((_, index) => (
            <li
              key={index}
              className="flex items-center justify-between gap-3 border-b border-hairline px-2 py-3"
            >
              <Skeleton className="h-4 flex-1 max-w-[60%]" />
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-3 w-12" />
            </li>
          ))}
        </ul>
      ) : null}

      {hasNoSetlists ? (
        <div className="border-t border-hairline py-16 text-center">
          <p className="text-body text-fg-muted">
            Setlists are services. Create the first one.
          </p>
          <div className="mt-4">
            <Button onClick={() => setIsFormOpen(true)} variant="outline">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              New setlist
            </Button>
          </div>
        </div>
      ) : null}

      <div ref={search.resultsRef}>
        {!isLoading && isClosestOnly ? (
          <NoMatchRow
            query={shownQuery}
            noun="setlist"
            closestCount={shownSetlists.length}
            onAdd={handleAddSearched}
          />
        ) : null}

        <ul onKeyDown={search.handleListKeyDown}>
          <SetlistRows
            setlists={shownSetlists}
            query={isClosestOnly ? "" : shownQuery}
            foundByDateIds={foundByDateIds}
            onEdit={setEditingSetlist}
            onDelete={setDeletingSetlist}
          />
        </ul>
      </div>

      <SetlistForm
        open={isFormOpen || Boolean(editingSetlist)}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseForm();
          }
        }}
        setlist={editingSetlist ?? undefined}
        initialName={newSetlistName}
        onSubmit={editingSetlist ? handleEditSubmit : handleAddSubmit}
      />

      <AlertDialog
        open={Boolean(deletingSetlist)}
        onOpenChange={(open) => {
          if (!open) {
            setDeletingSetlist(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete setlist?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes{" "}
              <span className="text-fg">{deletingSetlist?.name}</span> and its
              song order. The songs stay in your library.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleConfirmDelete}>
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
