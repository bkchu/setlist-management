import { useState } from "react";
import { AppLayout } from "@/components/layout/app-layout";
import { useSettings } from "@/hooks/use-settings";
import { useSongs } from "@/hooks/use-songs";
import { toast } from "sonner";
import { Song } from "@/types";
import { Button } from "@/components/ui/button";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { OneTouchSongItem as QuickAccessSongItem } from "@/components/settings/one-touch-song-item";
import { SongSearchCombobox } from "@/components/songs/song-search-combobox";
import { JoinCodeManager } from "@/components/organization/join-code-manager";
import { LogOutIcon, PlusIcon } from "lucide-react";
import { useAuth } from "@/hooks/use-auth";

const MAX_QUICK_ACCESS_SONGS = 3;

function QuickAccessSongSlot({
  index,
  song,
  onRemove,
  onAdd,
  songs,
  existingSongIds,
  isLoading,
}: {
  index: number;
  song?: Song;
  onRemove?: () => void;
  onAdd: (songId: string) => void;
  songs: Song[];
  existingSongIds: string[];
  isLoading: boolean;
}) {
  const [isAdding, setIsAdding] = useState(false);

  const availableSongs = songs.filter(
    (libSong) => !existingSongIds.includes(libSong.id) || libSong.id === song?.id
  );

  const handleAddSong = (songId: string) => {
    onAdd(songId);
    setIsAdding(false);
  };

  if (isLoading) {
    return (
      <div className="flex items-center gap-3 border-b border-hairline px-2 py-3 animate-pulse">
        <span className="text-mono text-fg-dim w-5 text-right">{index + 1}</span>
        <div className="h-3.5 w-32 rounded bg-surface-elevated" />
      </div>
    );
  }

  if (!song) {
    if (isAdding) {
      return (
        <div className="border-b border-hairline px-2 py-3 flex flex-col gap-2">
          <div className="flex items-center gap-3">
            <span className="text-mono text-fg-dim w-5 text-right">
              {index + 1}
            </span>
            <span className="text-label text-fg-muted">Choose a song</span>
          </div>
          <SongSearchCombobox
            songs={availableSongs}
            onSelect={handleAddSong}
            placeholder="Search songs"
          />
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setIsAdding(false)}
          >
            Cancel
          </Button>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setIsAdding(true)}
        className="group flex w-full items-center gap-3 border-b border-hairline px-2 py-3 text-left transition-colors duration-fast ease-out-quart hover:bg-surface-elevated"
      >
        <span className="text-mono text-fg-dim w-5 text-right">
          {index + 1}
        </span>
        <span className="flex-1 text-body text-fg-muted group-hover:text-fg">
          Add song to slot {index + 1}
        </span>
        <PlusIcon
          className="h-3.5 w-3.5 touch:h-[18px] touch:w-[18px] text-fg-dim group-hover:text-fg"
          strokeWidth={1.75}
        />
      </button>
    );
  }

  return (
    <QuickAccessSongItem song={song} index={index} onRemove={onRemove!} />
  );
}

export default function Settings() {
  const {
    settings,
    updateOneTouchSongs,
    isLoading: isSettingsLoading,
  } = useSettings();
  const { songs } = useSongs();
  const { user, logout } = useAuth();

  const quickAccessSongs = settings.oneTouchSongs.songIds
    .map((id) => songs.find((song) => song.id === id))
    .filter((song) => song !== undefined) as Song[];

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;

    if (over && active.id !== over.id) {
      const oldIndex = quickAccessSongs.findIndex(
        (song) => song.id === active.id
      );
      const newIndex = quickAccessSongs.findIndex(
        (song) => song.id === over.id
      );

      const newOrder = arrayMove(quickAccessSongs, oldIndex, newIndex);

      updateOneTouchSongs(newOrder.map((song) => song.id))
        .then(() => {
          toast.success("Reordered", {
            description: "Quick access order updated",
          });
        })
        .catch(() => {
          toast.error("Failed to reorder");
        });
    }
  };

  const handleAddSong = (songId: string, slotIndex: number) => {
    if (!songId) {
      return;
    }

    if (settings.oneTouchSongs.songIds.includes(songId)) {
      toast.error("Already added", {
        description: "This song is already in quick access.",
      });
      return;
    }

    const newSongIds = [...settings.oneTouchSongs.songIds];
    newSongIds.splice(slotIndex, 0, songId);

    updateOneTouchSongs(newSongIds.slice(0, MAX_QUICK_ACCESS_SONGS))
      .then(() => {
        const song = songs.find((libSong) => libSong.id === songId);
        toast.success("Added to quick access", {
          description: song
            ? `${song.title} now in slot ${slotIndex + 1}.`
            : "Song added",
        });
      })
      .catch(() => {
        toast.error("Failed to add");
      });
  };

  const handleRemoveSong = (songId: string) => {
    const song = songs.find((libSong) => libSong.id === songId);
    const newSongIds = settings.oneTouchSongs.songIds.filter(
      (id) => id !== songId
    );

    updateOneTouchSongs(newSongIds)
      .then(() => {
        toast.success("Removed", {
          description: song
            ? `${song.title} removed from quick access.`
            : "Song removed",
        });
      })
      .catch(() => {
        toast.error("Failed to remove");
      });
  };

  const slots = Array.from({ length: MAX_QUICK_ACCESS_SONGS }, (_, index) => {
    return quickAccessSongs[index] || null;
  });

  return (
    <AppLayout title="Settings">
      <div className="flex flex-col gap-12">
        {/* Quick Access */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-headline text-fg">Quick access</h2>
            <p className="mt-1 text-body text-fg-muted">
              Pin up to 3 songs for instant access during live sessions. Drag
              to reorder.
            </p>
          </div>

          <div className="border-t border-hairline">
            {quickAccessSongs.length > 0 ? (
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={quickAccessSongs.map((song) => song.id)}
                  strategy={verticalListSortingStrategy}
                >
                  {slots.map((song, index) => (
                    <QuickAccessSongSlot
                      key={song?.id || `empty-${index}`}
                      index={index}
                      song={song || undefined}
                      onRemove={
                        song ? () => handleRemoveSong(song.id) : undefined
                      }
                      onAdd={(songId) => handleAddSong(songId, index)}
                      songs={songs}
                      existingSongIds={settings.oneTouchSongs.songIds}
                      isLoading={isSettingsLoading}
                    />
                  ))}
                </SortableContext>
              </DndContext>
            ) : (
              slots.map((_, index) => (
                <QuickAccessSongSlot
                  key={`empty-${index}`}
                  index={index}
                  onAdd={(songId) => handleAddSong(songId, index)}
                  songs={songs}
                  existingSongIds={[]}
                  isLoading={isSettingsLoading}
                />
              ))
            )}
          </div>

          {quickAccessSongs.length > 0 ? (
            <div className="text-label text-fg-dim font-mono text-right">
              {quickAccessSongs.length}/{MAX_QUICK_ACCESS_SONGS} slots used
            </div>
          ) : null}
        </section>

        {/* Team */}
        <section className="flex flex-col gap-4">
          <div>
            <h2 className="text-headline text-fg">Team</h2>
            <p className="mt-1 text-body text-fg-muted">
              Invite members to collaborate on setlists.
            </p>
          </div>
          <JoinCodeManager />
        </section>

        {/* The sidebar holds the account menu from md up. */}
        <section className="flex flex-col gap-4 md:hidden">
          <div>
            <h2 className="text-headline text-fg">Account</h2>
            <p className="mt-1 text-body text-fg-muted">
              {user?.name} · {user?.email}
            </p>
          </div>
          <div>
            <Button variant="outline" onClick={logout}>
              <LogOutIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
              Log out
            </Button>
          </div>
        </section>
      </div>
    </AppLayout>
  );
}
