import {
  linkOptions,
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { useGetSong } from "@/api/songs/get";
import { useUpdateSong } from "@/api/songs/put";
import { useDeleteSong } from "@/api/songs/delete";
import { useState, useEffect } from "react";
import { Header } from "@/components/layout/header";
import { Breadcrumb } from "@/components/ui/breadcrumb";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SongForm } from "@/components/songs/song-form";
import { SongKeyHistory } from "@/components/songs/SongKeyHistory";
import { format } from "date-fns";
import {
  EditIcon,
  Loader2Icon,
  Trash2Icon,
  MoreVerticalIcon,
} from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import {
  KeyedSongFiles,
  SectionOrder,
  Song,
  normalizeSectionOrder,
} from "@/types";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import { SongFileManager } from "@/components/songs/SongFileManager";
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

export default function SongPage() {
  const { id } = useParams({ strict: false });
  const navigate = useNavigate();
  const { data: song, isLoading: isSongLoading } = useGetSong({ songId: id });
  const updateSongMutation = useUpdateSong();
  const deleteSongMutation = useDeleteSong();
  const [isEditing, setIsEditing] = useState(false);
  const [sectionOrder, setSectionOrder] = useState<SectionOrder>([]);
  const [isSavingOrder, setIsSavingOrder] = useState(false);
  const [isDeleteDialogOpen, setIsDeleteDialogOpen] = useState(false);

  useEffect(() => {
    if (isSongLoading) {
      return;
    }

    if (!song) {
      navigate({ to: "/songs" });
      toast.error("Song not found", {
        description: "The requested song could not be found.",
      });
    }
  }, [song, isSongLoading, navigate]);

  useEffect(() => {
    setSectionOrder(normalizeSectionOrder(song?.defaultSectionOrder));
  }, [song]);

  const handleEditSong = async (songData: Partial<Song>) => {
    if (!song) {
      return;
    }

    try {
      await updateSongMutation.mutateAsync({ id: song.id, payload: songData });
      setIsEditing(false);
      toast.success("Song updated", {
        description: "Your changes have been saved.",
      });
    } catch {
      toast.error("Couldn't save changes", {
        description: "Try again in a moment.",
      });
    }
  };

  const handleSaveSectionOrder = async () => {
    if (!song) {
      return;
    }

    setIsSavingOrder(true);

    try {
      await updateSongMutation.mutateAsync({
        id: song.id,
        payload: { defaultSectionOrder: sectionOrder },
      });
      toast.success("Section order saved", {
        description: "Defaults will prefill when you add this song to a setlist.",
      });
    } catch {
      toast.error("Couldn't save section order");
    } finally {
      setIsSavingOrder(false);
    }
  };

  const handleFilesChange = async (keyedFiles: KeyedSongFiles) => {
    if (!song) {
      return;
    }

    try {
      await updateSongMutation.mutateAsync({
        id: song.id,
        payload: { keyedFiles },
      });
      toast.success("Files updated");
    } catch {
      toast.error("Couldn't update files");
    }
  };

  const handleDeleteSong = async () => {
    if (!song) {
      return;
    }

    try {
      await deleteSongMutation.mutateAsync(song.id);
      toast.success("Song deleted");
      setIsDeleteDialogOpen(false);
      navigate({ to: "/songs" });
    } catch {
      toast.error("Couldn't delete song");
    }
  };

  // Loading state: skeleton in content (no spinner per DESIGN.md)
  if (!song && isSongLoading) {
    return (
      <div className="flex flex-col">
        <Header title="Song" />
        <main className="flex-1 bg-surface-base">
          <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
            <Skeleton className="h-3 w-32 mb-6" />
            <Skeleton className="h-6 w-64 mb-2" />
            <Skeleton className="h-4 w-40 mb-8" />
            <Skeleton className="h-px w-full mb-6" />
            <Skeleton className="h-32 w-full mb-6" />
            <Skeleton className="h-32 w-full" />
          </div>
        </main>
      </div>
    );
  }

  if (!song) {
    return null;
  }

  return (
    <div className="flex flex-col">
      <Header
        title={song.title}
        subtitle={song.artist || undefined}
      >
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="Actions">
              <MoreVerticalIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setIsEditing(true)}>
              <EditIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              Edit
            </DropdownMenuItem>
            <DropdownMenuItem
              className="text-coral focus:text-coral data-[highlighted]:text-coral"
              onSelect={() => setIsDeleteDialogOpen(true)}
            >
              <Trash2Icon className="h-3.5 w-3.5" strokeWidth={1.75} />
              Delete
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </Header>

      <main className="flex-1 bg-surface-base">
        <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
          <div className="mb-6">
            <Breadcrumb
              items={[
                { label: "Songs", link: linkOptions({ to: "/songs" }) },
                {
                  label: song.title,
                  link: linkOptions({
                    to: "/song/$id",
                    params: { id: song.id },
                  }),
                },
              ]}
            />
          </div>

          {/* Doc-style headline */}
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 pb-6 border-b border-hairline">
            <h1 className="text-headline text-fg">{song.title}</h1>
            {song.artist ? (
              <>
                <span aria-hidden className="text-fg-dim">·</span>
                <span className="text-body text-fg-muted">{song.artist}</span>
              </>
            ) : null}
          </div>

          {/* Last updated meta */}
          <div className="py-3 text-mono text-fg-dim border-b border-hairline">
            Updated {format(new Date(song.updatedAt), "MMM d, yyyy")}
          </div>

          {/* Notes block: hairline divider, no italic, no side-stripe */}
          {song.notes ? (
            <section className="py-6 border-b border-hairline">
              <div className="text-label text-fg-dim uppercase tracking-wide mb-2">
                Notes
              </div>
              <p className="text-body text-fg max-w-prose">{song.notes}</p>
            </section>
          ) : null}

          {/* Key history */}
          {song.keyHistory && song.keyHistory.length > 0 ? (
            <section className="py-6 border-b border-hairline">
              <div className="text-label text-fg-dim uppercase tracking-wide mb-3">
                Key history
              </div>
              <SongKeyHistory keyHistory={song.keyHistory} />
            </section>
          ) : null}

          {/* Files */}
          <section className="py-6 border-b border-hairline">
            <div className="text-label text-fg-dim uppercase tracking-wide mb-3">
              Files
            </div>
            <SongFileManager song={song} onFilesChange={handleFilesChange} />
          </section>

          {/* Default section order */}
          <section className="py-6">
            <div className="flex items-baseline justify-between mb-3 gap-4 flex-wrap">
              <div>
                <div className="text-label text-fg-dim uppercase tracking-wide">
                  Default section order
                </div>
                <p className="mt-1 text-body text-fg-muted max-w-prose">
                  Prefills when you add this song to a setlist. Override per setlist if needed.
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <Button
                  variant="ghost"
                  onClick={() => setSectionOrder([])}
                  disabled={sectionOrder.length === 0 || isSavingOrder}
                >
                  Clear
                </Button>
                <Button
                  onClick={handleSaveSectionOrder}
                  disabled={isSavingOrder}
                >
                  {isSavingOrder ? (
                    <>
                      <Loader2Icon
                        className="h-3 w-3 animate-spin"
                        strokeWidth={1.75}
                      />
                      Saving
                    </>
                  ) : (
                    "Save order"
                  )}
                </Button>
              </div>
            </div>
            <SectionOrderEditor
              value={sectionOrder}
              onChange={setSectionOrder}
            />
          </section>
        </div>
      </main>

      <SongForm
        open={isEditing}
        onOpenChange={setIsEditing}
        song={song}
        onSubmit={handleEditSong}
      />

      <AlertDialog
        open={isDeleteDialogOpen}
        onOpenChange={(open) => {
          if (!deleteSongMutation.isPending) {
            setIsDeleteDialogOpen(open);
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete song?</AlertDialogTitle>
            <AlertDialogDescription>
              This removes <span className="text-fg">{song.title}</span> and
              its files from your library. Existing setlists will no longer
              show this song.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleteSongMutation.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteSong}
              disabled={deleteSongMutation.isPending}
            >
              {deleteSongMutation.isPending ? (
                <>
                  <Loader2Icon
                    className="h-3 w-3 animate-spin"
                    strokeWidth={1.75}
                  />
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
