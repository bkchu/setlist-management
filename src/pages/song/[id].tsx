import {
  useLocation,
  useNavigate,
  useParams,
  useRouter,
} from "@tanstack/react-router";
import { useGetSetlistsByOrganization } from "@/api/setlists/list";
import { useGetSong } from "@/api/songs/get";
import { useUpdateSong } from "@/api/songs/put";
import type { SongChanges, SongFileChanges } from "@/api/songs/put";
import { announceSongVideo } from "@/lib/announce-song-video";
import { listLastVideos } from "@/lib/song-video";
import { useAuth } from "@/hooks/use-auth";
import { useDeleteSong } from "@/api/songs/delete";
import { useState, useEffect, useMemo } from "react";
import type { MouseEvent } from "react";
import { Header } from "@/components/layout/header";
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
import { SectionOrder, SongVideoChange, normalizeSectionOrder } from "@/types";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import { SongVideoSection } from "@/components/songs/song-video-section";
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
  const router = useRouter();
  const isOpenedFromSongs = useLocation({
    select: (location) => Boolean(location.state.fromSongs),
  });
  const { data: song, isLoading: isSongLoading } = useGetSong({ songId: id });
  const { user } = useAuth();
  const { data: teamSetlists } = useGetSetlistsByOrganization(user?.organizationId);
  const lastVideo = useMemo(
    () => (id ? listLastVideos(teamSetlists ?? [], undefined).get(id) : undefined),
    [teamSetlists, id]
  );
  const updateSongMutation = useUpdateSong();
  const deleteSongMutation = useDeleteSong();
  const [isEditing, setIsEditing] = useState(false);
  const savedSectionOrder = useMemo(
    () => normalizeSectionOrder(song?.defaultSectionOrder),
    [song?.defaultSectionOrder]
  );
  // Kept apart from the saved order, so a refresh of the song does not drop an order that is not saved yet.
  const [editedOrder, setEditedOrder] = useState<{
    songId: string;
    order: SectionOrder;
  } | null>(null);
  const sectionOrder =
    editedOrder && editedOrder.songId === song?.id
      ? editedOrder.order
      : savedSectionOrder;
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

  // One step back returns to the same search and place in the list; the plain link would open the list at the top.
  const handleBack = (eventArgs: MouseEvent) => {
    const opensNewTab = eventArgs.metaKey || eventArgs.ctrlKey || eventArgs.shiftKey;

    if (!isOpenedFromSongs || opensNewTab) {
      return;
    }

    eventArgs.preventDefault();
    router.history.back();
  };

  // Rejections reach the form, which says what failed and stays open.
  const handleEditSong = async (changes: SongChanges) => {
    if (!song) {
      return;
    }

    await updateSongMutation.mutateAsync({ id: song.id, payload: changes });
    setIsEditing(false);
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
      setEditedOrder(null);
      toast.success("Section order saved", {
        description: "Defaults will prefill when you add this song to a setlist.",
      });
    } catch {
      toast.error("Couldn't save section order");
    } finally {
      setIsSavingOrder(false);
    }
  };

  // Rejections reach the file manager, which says what failed.
  const handleFilesChange = async (changes: SongFileChanges) => {
    if (!song) {
      return;
    }

    await updateSongMutation.mutateAsync({ id: song.id, payload: changes });
  };

  // Rejections reach the video's dialog, which says what failed and stays open.
  const handleVideoChange = async (videoChange: SongVideoChange) => {
    if (!song) {
      return;
    }

    await updateSongMutation.mutateAsync({ id: song.id, payload: { videoChange } });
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
        back={{ to: "/songs", label: "Songs", onClick: handleBack }}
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
              className="text-coral focus:text-coral data-highlighted:text-coral"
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
          {/* Last updated meta */}
          <div className="pb-3 text-mono text-fg-muted border-b border-hairline">
            Updated {format(new Date(song.updatedAt), "MMM d, yyyy")}
          </div>

          {/* Notes block: hairline divider, no italic, no side-stripe */}
          {song.notes ? (
            <section className="py-6 border-b border-hairline">
              <div className="text-label text-fg-dim uppercase tracking-wide mb-2">
                Notes
              </div>
              <p className="text-body text-fg max-w-prose whitespace-pre-line wrap-anywhere">{song.notes}</p>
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

          <section className="py-6 border-b border-hairline">
            <SongVideoSection
              key={song.id}
              song={song}
              lastVideo={lastVideo}
              onSave={handleVideoChange}
              onSaved={(saved, replaced) => {
                if (replaced) {
                  announceSongVideo(saved, () =>
                    handleVideoChange({ video: replaced, replaces: saved })
                  );
                } else {
                  toast.success("Video saved");
                }
              }}
            />
          </section>

          {/* Files */}
          <section className="py-6 border-b border-hairline">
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
            </div>
            <SectionOrderEditor
              value={sectionOrder}
              onChange={(order) => setEditedOrder({ songId: song.id, order })}
            />
            <div className="mt-4 flex justify-end">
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
