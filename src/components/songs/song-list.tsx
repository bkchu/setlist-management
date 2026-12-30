import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import type { KeyboardEvent } from "react";
import { useLocation, useNavigate } from "@tanstack/react-router";
import { Loader2, Plus, Trash2Icon } from "lucide-react";
import type { SongChanges } from "@/api/songs/put";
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
import { useSongQuery } from "@/hooks/use-song-query";
import { searchSongs } from "@/lib/song-search";
import type { Song } from "@/types";
import { SongForm } from "./song-form";
import { SongRows } from "./song-rows";
import { SongSearchField } from "./song-search-field";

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

  const { query, setQuery, saveQuery } = useSongQuery();
  const shownQuery = useDeferredValue(query).trim();
  const { songs: shownSongs, isClosestOnly } = useMemo(
    () => searchSongs(songs, shownQuery),
    [songs, shownQuery]
  );
  const searchBarRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const scrolledForRef = useRef(shownQuery);

  // Someone who searches from far down the list would otherwise be left past the end of the results.
  useEffect(() => {
    if (scrolledForRef.current === shownQuery) {
      return;
    }

    scrolledForRef.current = shownQuery;

    const resultsTop = resultsRef.current?.getBoundingClientRect().top ?? 0;
    const barBottom = searchBarRef.current?.getBoundingClientRect().bottom ?? 0;

    if (resultsTop < barBottom) {
      window.scrollBy(0, resultsTop - barBottom);
    }
  }, [shownQuery]);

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

  const handleMoveToResults = () => {
    resultsRef.current?.querySelector<HTMLElement>("[data-song-link]")?.focus();
  };

  const handleListKeyDown = (eventArgs: KeyboardEvent<HTMLUListElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[eventArgs.key];
    const links = [
      ...eventArgs.currentTarget.querySelectorAll<HTMLElement>("[data-song-link]"),
    ];
    const focusedIndex = links.findIndex((link) => link === eventArgs.target);

    if (!step || focusedIndex === -1) {
      return;
    }

    eventArgs.preventDefault();

    if (focusedIndex + step < 0) {
      searchBarRef.current?.querySelector("input")?.focus();
    } else {
      links[focusedIndex + step]?.focus();
    }
  };

  const hasNoSongs = !isLoading && songs.length === 0;

  return (
    <div>
      {hasNoSongs ? null : (
        <div
          ref={searchBarRef}
          className="sticky top-0 z-10 -mt-4 border-b border-hairline bg-surface-base py-4"
        >
          <SongSearchField
            query={query}
            onQueryChange={setQuery}
            onCommit={saveQuery}
            onMoveToResults={handleMoveToResults}
            songCount={songs.length}
            matchCount={isLoading || isClosestOnly ? null : shownSongs.length}
          />
          <p role="status" className="sr-only">
            {shownQuery && !isLoading
              ? `${isClosestOnly ? 0 : shownSongs.length} of ${songs.length} songs match`
              : ""}
          </p>
        </div>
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

      <div ref={resultsRef}>
        {!isLoading && isClosestOnly ? (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b border-hairline px-2 py-4">
            <p className="min-w-0 text-body text-fg-muted wrap-break-word">
              No song matches <span className="text-fg">{shownQuery}</span>.
              {shownSongs.length === 1 ? " This one comes close." : ""}
              {shownSongs.length > 1 ? " These come close." : ""}
            </p>
            <Button variant="outline" onClick={handleAddSearched}>
              <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
              Add as a new song
            </Button>
          </div>
        ) : null}

        <ul onKeyDown={handleListKeyDown}>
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
