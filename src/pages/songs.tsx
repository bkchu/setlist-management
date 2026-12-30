import { SongList } from "@/components/songs/song-list";
import { toast } from "sonner";
import { Song } from "@/types";
import { useAuth } from "@/hooks/use-auth";
import { useGetSongsByOrganization } from "@/api/songs/list";
import { useCreateSong } from "@/api/songs/post";
import { useUpdateSong } from "@/api/songs/put";
import type { SongChanges } from "@/api/songs/put";
import { useDeleteSong } from "@/api/songs/delete";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";
import { useNavigate } from "@tanstack/react-router";

export default function Songs() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const {
    data: songs = [],
    isLoading,
    isPending,
  } = useGetSongsByOrganization(user?.organizationId);
  const createSong = useCreateSong();
  const updateSong = useUpdateSong();
  const deleteSong = useDeleteSong();

  const handleAddSong = async (songData: Partial<Song>) => {
    try {
      if (!user?.organizationId) throw new Error("No organization selected");
      const created = await createSong.mutateAsync({
        title: songData.title!,
        artist: songData.artist,
        notes: songData.notes,
        files: songData.files,
        keyedFiles: songData.keyedFiles,
        organizationId: user.organizationId,
      });
      toast.success("Song created", {
        description: "Add charts and set up the default section order.",
      });
      navigate({ to: "/song/$id", params: { id: created.id } });
    } catch (error) {
      toast.error("Couldn't create song", {
        description:
          error instanceof Error ? error.message : "Try again in a moment.",
      });
    }
  };

  // Rejections reach the form, which says what failed and stays open.
  const handleEditSong = async (id: string, changes: SongChanges) => {
    await updateSong.mutateAsync({ id, payload: changes });
  };

  const handleDeleteSong = async (id: string) => {
    try {
      await deleteSong.mutateAsync(id);
      toast.success("Song deleted", {
        description: "The song has been removed from your library",
      });
    } catch (error) {
      toast.error("Error", {
        description:
          error instanceof Error ? error.message : "Failed to delete song",
      });
    }
  };

  return (
    <AppLayout
      title="Songs"
      headerChildren={
        <Button
          aria-label="New song"
          onClick={() => navigate({ to: ".", search: true, state: { openNew: true } })}
        >
          <Plus className="h-3.5 w-3.5" strokeWidth={1.75} />
          <span className="hidden sm:inline">New song</span>
        </Button>
      }
    >
      <SongList
        songs={songs}
        isLoading={isLoading || isPending}
        onAddSong={handleAddSong}
        onEditSong={handleEditSong}
        onDeleteSong={handleDeleteSong}
      />
    </AppLayout>
  );
}
