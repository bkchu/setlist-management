import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Loader2, Plus, Trash2Icon } from "lucide-react";
import type { SongChanges } from "@/api/songs/put";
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
import { searchSongs } from "@/lib/song-search";
import type { Song } from "@/types";
import { SongForm } from "./song-form";
import { SongRows } from "./song-rows";

interface SongListProps {
  songs: Song[];
  isLoading?: boolean;
  onAddSong: (song: Partial<Song>) => void;
  /** Rejects when the changes were not saved. */
  onEditSong: (id: string, changes: SongChanges) => Promise<void>;
  onDeleteSong: (id: string) => void;
}

export function SongList({
  songs,
  isLoading = false,
  onAddSong,
  onEditSong,
  onDeleteSong,
}: SongListProps) {
  const [showAddForm, setShowAddForm] = useState(false);
  const [editingSong, setEditingSong] = useState<Song | null>(null);
  const [deletingSong, setDeletingSong] = useState<Song | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [newSongTitle, setNewSongTitle] = useState("");

  const search = useListSearch();
  const { shownQuery } = search;
  const { entries: shownSongs, isClosestOnly } = useMemo(
    () => searchSongs(songs, shownQuery),
    [songs, shownQuery]
  );

  const shouldOpenNew = useLocation({
    select: (location) => Boolean(location.state.openNew),
  });
  const navigate = useNavigate();

  useEffect(() => {
    if (!shouldOpenNew) {
      return;
    }

    setNewSongTitle("");
    setShowAddForm(true);
    navigate({ to: ".", search: true, replace: true });
  }, [shouldOpenNew, navigate]);

  const handleAddSubmit = async (songData: Partial<Song>) => {
    await Promise.resolve(onAddSong(songData));
    setShowAddForm(false);
  };

  const handleEditSubmit = async (changes: SongChanges) => {
    if (editingSong) {
      await onEditSong(editingSong.id, changes);
      setEditingSong(null);
    }
  };

  const handleCloseForm = () => {
    setShowAddForm(false);
    setEditingSong(null);
  };

  const handleConfirmDelete = async () => {
    if (!deletingSong) {
      return;
    }

    setIsDeleting(true);

    try {
      await Promise.resolve(onDeleteSong(deletingSong.id));
    } finally {
      setIsDeleting(false);
      setDeletingSong(null);
    }
  };

  const handleAddSearched = () => {
    setNewSongTitle(shownQuery);
    setShowAddForm(true);
  };

  const handleOpenSimilar = (song: Song) => {
    handleCloseForm();
    navigate({ to: "/song/$id", params: { id: song.id }, state: { fromList: true } });
  };

  const hasNoSongs = !isLoading && songs.length === 0;

  return (
    <div>
      {hasNoSongs ? null : (
        <ListSearchBar
          search={search}
          noun="songs"
          totalCount={songs.length}
          matchCount={isClosestOnly ? 0 : shownSongs.length}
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
              <div className="flex-1 min-w-0 flex flex-col gap-1.5">
                <Skeleton className="h-4 w-3/5" />
                <Skeleton className="h-3 w-2/5" />
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      {hasNoSongs ? (
        <div className="border-t border-hairline py-16 text-center">
          <p className="text-body text-fg-muted">
            Your song library is empty.
          </p>
          <div className="mt-4">
            <Button onClick={() => setShowAddForm(true)} variant="outline">
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add first song
            </Button>
          </div>
        </div>
      ) : null}

      <div ref={search.resultsRef}>
        {!isLoading && isClosestOnly ? (
          <NoMatchRow
            query={shownQuery}
            noun="song"
            closestCount={shownSongs.length}
            onAdd={handleAddSearched}
          />
        ) : null}

        <ul onKeyDown={search.handleListKeyDown}>
          <SongRows
            songs={shownSongs}
            query={isClosestOnly ? "" : shownQuery}
            onEdit={setEditingSong}
            onDelete={setDeletingSong}
          />
        </ul>
      </div>

      <SongForm
        open={showAddForm || Boolean(editingSong)}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseForm();
          }
        }}
        song={editingSong ?? undefined}
        initialTitle={newSongTitle}
        library={{ songs, hint: "Pick it to open it.", onPick: handleOpenSimilar }}
        onSubmit={editingSong ? handleEditSubmit : handleAddSubmit}
      />

      <AlertDialog
        open={Boolean(deletingSong)}
        onOpenChange={(open) => {
          if (!open && !isDeleting) {
            setDeletingSong(null);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete song?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes <span className="text-fg">{deletingSong?.title}</span>{" "}
              from your library. Existing setlists will no longer show it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDelete}
              disabled={isDeleting}
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Deleting
                </>
              ) : (
                <>
                  <Trash2Icon className="h-3 w-3" strokeWidth={1.75} />
                  Delete
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
