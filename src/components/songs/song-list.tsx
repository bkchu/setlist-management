import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  MoreHorizontal,
  Plus,
  StarIcon,
  Trash2Icon,
  Loader2,
} from "lucide-react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { AnimatePresence, motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Song, SongFile, getAllKeyedFiles } from "@/types";
import { SongForm } from "./song-form";
import { useSettings } from "@/hooks/use-settings";
import { toast } from "sonner";
import { SongSearchCombobox } from "./song-search-combobox";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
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

interface SongListProps {
  songs: Song[];
  isLoading?: boolean;
  onAddSong: (song: Partial<Song>) => void;
  onEditSong: (id: string, song: Partial<Song>) => void;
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
  const { settings, updateOneTouchSongs } = useSettings();

  const shouldOpenNew = useLocation({
    select: (location) => Boolean(location.state.openNew),
  });
  const navigate = useNavigate();

  useEffect(() => {
    if (!shouldOpenNew) {
      return;
    }

    setShowAddForm(true);
    navigate({ to: ".", replace: true });
  }, [shouldOpenNew, navigate]);

  const handleAddSubmit = async (songData: Partial<Song>) => {
    await Promise.resolve(onAddSong(songData));
    setShowAddForm(false);
  };

  const handleEditSubmit = async (songData: Partial<Song>) => {
    if (editingSong) {
      await Promise.resolve(onEditSong(editingSong.id, songData));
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

  const toggleOneTouch = (song: Song, eventArgs: React.MouseEvent) => {
    eventArgs.preventDefault();
    eventArgs.stopPropagation();

    const isOneTouch = settings.oneTouchSongs.songIds.includes(song.id);
    const newSongIds = isOneTouch
      ? settings.oneTouchSongs.songIds.filter(
          (oneTouchId) => oneTouchId !== song.id
        )
      : [...settings.oneTouchSongs.songIds, song.id].slice(0, 3);

    updateOneTouchSongs(newSongIds)
      .then(() => {
        toast(
          isOneTouch ? "Removed from Quick Access" : "Added to Quick Access",
          {
            description: isOneTouch
              ? `${song.title} removed`
              : `${song.title} added`,
          }
        );
      })
      .catch(() => {
        toast.error("Couldn't update Quick Access");
      });
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Toolbar */}
      <div className="flex items-center gap-2">
        <div className="flex-1 min-w-0">
          <SongSearchCombobox songs={songs} />
        </div>
        <Button onClick={() => setShowAddForm(true)}>
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">New song</span>
        </Button>
      </div>

      {isLoading ? (
        <ul className="border-t border-hairline">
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
      ) : songs.length === 0 ? (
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
      ) : (
        <ul className="border-t border-hairline">
          <AnimatePresence>
            {songs.map((song) => {
              const isOneTouch = settings.oneTouchSongs.songIds.includes(
                song.id
              );
              const lastKey = song.keyHistory?.[0]?.key;
              // Files live under keyedFiles (key -> SongFile[]) post-migration;
              // song.files is the legacy flat array. Count unique paths across
              // every key plus any legacy files.
              const keyed = getAllKeyedFiles(song);
              const filePaths = new Set<string>();
              Object.values(keyed).forEach((keyFiles) => {
                (keyFiles || []).forEach((songFile: SongFile) =>
                  filePaths.add(songFile.path)
                );
              });
              (song.files || []).forEach((songFile) =>
                filePaths.add(songFile.path)
              );
              const fileCount = filePaths.size;

              return (
                <motion.li
                  key={song.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="border-b border-hairline"
                >
                  <Link
                    to="/song/$id"
                    params={{ id: song.id }}
                    className="group flex items-center gap-4 px-2 py-3 transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span
                          title={song.title}
                          className="min-w-0 block overflow-hidden text-ellipsis whitespace-nowrap text-title text-fg"
                        >
                          {song.title}
                        </span>
                        {song.artist ? (
                          <span className="text-label text-fg-muted truncate hidden sm:inline">
                            · {song.artist}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center gap-3 text-label text-fg-dim font-mono">
                        {lastKey ? (
                          <span className="inline-flex items-center rounded-sm border border-hairline px-1.5 py-px text-fg-muted">
                            {lastKey}
                          </span>
                        ) : (
                          <span>Never played</span>
                        )}
                        <span>
                          {fileCount} {fileCount === 1 ? "file" : "files"}
                        </span>
                      </div>
                    </div>

                    <div
                      className="flex items-center gap-0.5 transition-opacity duration-fast ease-out-quart"
                      onClick={(eventArgs) => eventArgs.preventDefault()}
                    >
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        className={cn(
                          "transition-opacity",
                          isOneTouch
                            ? "opacity-100 text-honey hover:text-honey"
                            : "mouse:opacity-0 mouse:group-hover:opacity-100 mouse:focus-visible:opacity-100 text-fg-muted"
                        )}
                        onClick={(eventArgs) =>
                          toggleOneTouch(song, eventArgs)
                        }
                        aria-label="Toggle quick access"
                      >
                        <StarIcon
                          className="h-3.5 w-3.5"
                          strokeWidth={1.75}
                          fill={isOneTouch ? "currentColor" : "none"}
                        />
                      </Button>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label="Actions"
                            className="mouse:opacity-0 mouse:group-hover:opacity-100 mouse:focus-visible:opacity-100"
                          >
                            <MoreHorizontal
                              className="h-3.5 w-3.5"
                              strokeWidth={1.75}
                            />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            onSelect={() => setEditingSong(song)}
                          >
                            Edit song
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            className="text-coral focus:text-coral data-[highlighted]:text-coral"
                            onSelect={() => setDeletingSong(song)}
                          >
                            Delete song
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </div>
                  </Link>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      <SongForm
        open={showAddForm || Boolean(editingSong)}
        onOpenChange={(open) => {
          if (!open) {
            handleCloseForm();
          }
        }}
        song={editingSong ?? undefined}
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
