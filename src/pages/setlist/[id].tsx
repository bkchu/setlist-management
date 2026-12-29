import {
  useNavigate,
  useParams,
} from "@tanstack/react-router";
import { useGetSetlist } from "@/api/setlists/get";
import {
  useUpdateSetlist,
  useUpdateSetlistSong,
  useUpdateSetlistSongs,
} from "@/api/setlists/put";
import type { SetlistSongChanges } from "@/api/setlists/put";
import { useSongs } from "@/hooks/use-songs";
import { useFileSlides } from "@/hooks/use-file-slides";
import { useReadAhead, useReadCharts } from "@/hooks/use-read-charts";
import { useSetlistKeys } from "@/hooks/use-setlist-keys";
import { useSetlistReadiness } from "@/hooks/useSetlistReadiness";
import { toast } from "sonner";
import { isUnread, listCharts, listChartsToReadAhead, pickCharts } from "@/lib/chords/chart-key";
import { isSameKey } from "@/lib/chords/chord";
import { describeOwnChart } from "@/lib/chords/chart-notice";
import { getNextStep, isBlocked, listChartsToCheck } from "@/lib/setlist-readiness";
import { pluralize } from "@/lib/pluralize";
import { formatDayWithYear } from "@/lib/dates";
import { isConflictError } from "@/lib/server-fn-error";
import { SetlistSong, Setlist, Song, SongFile } from "@/types";
import { startOfDay } from "date-fns";
import type { ChartToCheck, CountdownLabel } from "@/types/setlist-readiness";
import {
  GripVertical,
  Pencil as EditIcon,
} from "lucide-react";
import { useEffect, useState, useMemo, useCallback, useRef } from "react";
import React from "react";
import { AddSongDialog } from "@/components/setlists/AddSongDialog";
import { EditSongDialog } from "@/components/setlists/EditSongDialog";
import { SetlistChordCheck } from "@/components/setlists/setlist-chord-check";
import { SetlistSongList } from "@/components/setlists/SetlistSongList";
import { SetlistStatusStrip } from "@/components/setlists/SetlistStatusStrip";
import { FileViewer } from "@/components/setlists/FileViewer";
import { Header } from "@/components/layout/header";
import { OneTouchSongs } from "@/components/setlists/one-touch-songs";
import { SetlistForm } from "@/components/setlists/setlist-form";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {} from "@/components/ui/dialog";
import {
  DndContext,
  closestCenter,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  DragStartEvent,
  DragOverlay,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";

const MAX_COUNTDOWN_DAYS = 60;

/** Says why a save failed: the server's reason when someone else changed the setlist, else the given message. */
function showSaveError(error: unknown, fallback: string) {
  toast.error(isConflictError(error) ? error.message : fallback);
}

/** Lists the charts a coming setlist needs in another key, so they are ready before anyone opens them. */
function listUnreadForSetlist(setlist: Setlist | undefined): SongFile[] {
  if (!setlist || new Date(setlist.date) < startOfDay(new Date())) {
    return [];
  }

  return setlist.songs.flatMap(({ song, key }) => {
    // A chart in the team's key is read too: it may be saved wrong, and someone with a capo wants another key.
    const files = [...pickCharts(song, key).files, ...listChartsToReadAhead(song)];

    return [...new Map(files.map((file) => [file.id, file])).values()].filter(
      (file) => isUnread(file) && !file.reading
    );
  });
}

/** Moves one song a step up or down, or leaves the list alone at either end. */
function moveSong(
  setlistSongs: SetlistSong[],
  setlistSongId: string,
  direction: "up" | "down"
): SetlistSong[] {
  const from = setlistSongs.findIndex((setlistSong) => setlistSong.id === setlistSongId);
  const to = direction === "up" ? from - 1 : from + 1;

  if (from === -1 || to < 0 || to >= setlistSongs.length) {
    return setlistSongs;
  }

  return withListOrder(arrayMove(setlistSongs, from, to));
}

/** Moves a dragged song to where it was dropped: onto another song, or past the last one. */
function dropSong(
  setlistSongs: SetlistSong[],
  setlistSongId: string,
  overId: string
): SetlistSong[] {
  const from = setlistSongs.findIndex((setlistSong) => setlistSong.id === setlistSongId);
  const to =
    overId === "end-drop-zone"
      ? setlistSongs.length - 1
      : setlistSongs.findIndex((setlistSong) => setlistSong.id === overId);

  if (from === -1 || to === -1) {
    return setlistSongs;
  }

  return withListOrder(arrayMove(setlistSongs, from, to));
}

/** Numbers the songs from 1 in the order they are listed. */
function withListOrder(setlistSongs: SetlistSong[]): SetlistSong[] {
  return setlistSongs.map((setlistSong, index) => ({ ...setlistSong, order: index + 1 }));
}

function renderCountdown(label: CountdownLabel): string {
  switch (label.kind) {
    case 'today': {
      return 'Today';
    }
    case 'tomorrow': {
      return 'Tomorrow';
    }
    case 'future': {
      return `${label.dayName} in ${pluralize(label.days, 'day')}`;
    }
    case 'past': {
      return label.days > MAX_COUNTDOWN_DAYS ? '' : `${pluralize(label.days, 'day')} ago`;
    }
  }
}

// Drag preview during reorder. Hairline border + ambient-modal shadow.
const DragPreview = React.memo(function DragPreview({
  songId,
  setlist,
}: {
  songId: string;
  setlist: Setlist;
}) {
  const song = setlist.songs.find((setlistSong) => setlistSong.id === songId);
  const songIndex = setlist.songs.findIndex(
    (setlistSong) => setlistSong.id === songId
  );

  if (!song) {
    return null;
  }

  return (
    <div className="flex items-center gap-3 rounded-md border border-hairline bg-surface-overlay px-3 py-2.5 shadow-ambient-modal cursor-grabbing z-50">
      <GripVertical className="h-3.5 w-3.5 text-fg-muted" strokeWidth={1.75} />
      <span className="text-mono text-fg-dim w-5 text-right">
        {songIndex + 1}
      </span>
      <div className="min-w-0">
        <p className="text-title text-fg truncate">{song.song.title}</p>
        {song.song.artist ? (
          <p className="text-label text-fg-muted truncate">
            {song.song.artist}
          </p>
        ) : null}
      </div>
      {song.key ? (
        <span className="ml-2 inline-flex items-center rounded-sm border border-hairline px-1.5 py-0.5 font-mono text-label text-fg">
          {song.key}
        </span>
      ) : null}
    </div>
  );
});

export function SetlistPage() {
  const { id } = useParams({ strict: false });
  const { data: setlist, isLoading } = useGetSetlist({ setlistId: id });
  const { mutateAsync: updateSetlist } = useUpdateSetlist();
  const { mutateAsync: updateSetlistSong } = useUpdateSetlistSong();
  const { mutateAsync: updateSetlistSongs } = useUpdateSetlistSongs();
  const { songs } = useSongs();
  const navigate = useNavigate();

  // State management
  const [isEditingMetadata, setIsEditingMetadata] = useState(false);
  const [showAddSongModal, setShowAddSongModal] = useState(false);
  const [showCarousel, setShowCarousel] = useState(false);
  const [editingSong, setEditingSong] = useState<SetlistSong | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);
  /** Set by whoever leaves the viewer to change a song's team key, so they come back to the same chart. */
  const [teamKeyEdit, setTeamKeyEdit] = useState<{ songId: string; suggestedKey?: string }>();
  const [viewerSongId, setViewerSongId] = useState<string>();
  const [chartsToCheck, setChartsToCheck] = useState<ChartToCheck[]>([]);
  const [checkPosition, setCheckPosition] = useState(0);
  // One that someone deletes meanwhile is passed over.
  const remainingCharts = chartsToCheck.flatMap(({ songId, fileId }, position) => {
    const setlistSong = setlist?.songs.find((song) => song.songId === songId);
    const file =
      setlistSong && listCharts(setlistSong.song).find(({ id: chartId }) => chartId === fileId);

    return file ? [{ setlistSong, file, position }] : [];
  });
  const chartToCheck = remainingCharts.find(({ position }) => position >= checkPosition);
  const nextChartToCheck = remainingCharts.find(
    ({ position }) => chartToCheck && position > chartToCheck.position,
  );
  // The message about an added song keeps the callback from before that song was in the setlist.
  const setlistSongsRef = useRef(setlist?.songs);

  setlistSongsRef.current = setlist?.songs;

  const {
    teamKeys,
    droppedKeys,
    lastOwnKeys,
    getViewedKey,
    getPickedAt,
    pickOwnKey,
    markKeySeen,
    changeNotices,
  } = useSetlistKeys(setlist);
  const readCharts = useReadCharts();
  const handlePickKey = useCallback(
    (songId: string, key: string | undefined) => {
      const song = songs.find((candidate) => candidate.id === songId);

      pickOwnKey(songId, key);

      if (song) {
        readCharts(pickCharts(song, key ?? teamKeys[songId]).unread ?? []);
      }
    },
    [songs, pickOwnKey, readCharts, teamKeys]
  );
  const handleUseTeamKey = useCallback(
    (songId: string) => handlePickKey(songId, undefined),
    [handlePickKey]
  );
  const handleEditTeamKey = useCallback(
    (songId: string, suggestedKey: string | undefined) => {
      setTeamKeyEdit({ songId, suggestedKey });
      setShowCarousel(false);
      // Radix leaves the page unclickable when one dialog opens in the same tick another one closes.
      setTimeout(
        () => setEditingSong(setlist?.songs.find((song) => song.songId === songId) ?? null),
        0
      );
    },
    [setlist]
  );
  const ownCharts = useMemo(
    () =>
      new Map(
        Object.entries(teamKeys).flatMap(([songId, teamKey]) => {
          const viewedKey = getViewedKey(songId);

          return teamKey && !isSameKey(viewedKey, teamKey)
            ? [[songId, describeOwnChart({
                  teamKey,
                  key: viewedKey,
                  pickedAt: getPickedAt(songId),
                })] as const]
            : [];
        })
      ),
    [teamKeys, getViewedKey, getPickedAt]
  );
  const viewerKeys = useMemo(
    () => ({
      teamKeys,
      onPickKey: handlePickKey,
      onEditTeamKey: handleEditTeamKey,
      changeNotices,
      droppedKeys,
      lastOwnKeys,
      onSongShown: markKeySeen,
    }),
    [
      teamKeys,
      handlePickKey,
      handleEditTeamKey,
      changeNotices,
      droppedKeys,
      lastOwnKeys,
      markKeySeen,
    ]
  );

  useReadAhead(useMemo(() => listUnreadForSetlist(setlist), [setlist]));

  const songsNotInSetlist = useMemo(
    () =>
      songs.filter((song) => !setlist?.songs.some((s) => s.songId === song.id)),
    [songs, setlist]
  );

  // Create a stable reference to setlist.songs for callbacks
  const setlistSongsJson = useMemo(
    () => JSON.stringify(setlist?.songs ?? []),
    [setlist?.songs]
  );

  // Memoize the filter and resolver functions to prevent infinite loops
  const songFilter = useCallback(
    (song: Song) => !!setlist?.songs.some((s) => s.songId === song.id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setlistSongsJson]
  );

  const keyResolver = useCallback(
    (song: Song) => getViewedKey(song.id) || song.default_key || "",
    [getViewedKey]
  );

  const songOrderer = useCallback(
    (songs: Song[]) => {
      if (!setlist) return songs;

      // Create a map of song IDs to their order in the setlist
      const orderMap = new Map<string, number>();
      setlist.songs.forEach((setlistSong) => {
        orderMap.set(setlistSong.songId, setlistSong.order);
      });

      // Sort songs by their order in the setlist
      return [...songs].sort((a, b) => {
        const orderA = orderMap.get(a.id) || 0;
        const orderB = orderMap.get(b.id) || 0;
        return orderA - orderB;
      });
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setlistSongsJson]
  );

  // Use the new hook for file slides - always provide stable filter function
  const stableSongFilter = useCallback(
    (song: Song) => {
      if (!setlist) return false;
      return songFilter(song);
    },
    [setlist, songFilter]
  );

  const notesResolver = useCallback(
    (song: Song) => {
      const setlistSong = setlist?.songs.find((s) => s.songId === song.id);
      return setlistSong?.notes || "";
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setlistSongsJson]
  );

  const sectionOrderResolver = useCallback(
    (song: Song) => {
      const setlistSong = setlist?.songs.find((s) => s.songId === song.id);
      return setlistSong?.sectionOrder || setlistSong?.song.defaultSectionOrder;
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [setlistSongsJson]
  );

  const {
    flattenedSlides,
    setNumPages,
    isLoading: isFileSlidesLoading,
  } = useFileSlides({
    songs,
    songFilter: stableSongFilter,
    keyResolver,
    notesResolver,
    sectionOrderResolver,
    songOrderer,
  });

  // Callback to update PDF page counts when FileViewer discovers them
  const handlePdfPageCountDiscovered = useCallback(
    (path: string, numPages: number) => {
      setNumPages((prev) => {
        if (prev[path] === numPages) return prev;
        return { ...prev, [path]: numPages };
      });
    },
    [setNumPages]
  );

  // DnD Kit sensors for touch and keyboard support with mobile optimizations
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: {
        distance: 8, // Minimum distance before drag starts
      },
    }),
    useSensor(TouchSensor, {
      activationConstraint: {
        delay: 250, // 250ms delay before drag starts on touch
        tolerance: 5, // 5px tolerance for touch movement
      },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  useEffect(() => {
    if (!setlist && !isLoading) {
      navigate({ to: "/setlists" });
      toast.error("Setlist not found");
    }
  }, [setlist, navigate, isLoading]);

  // Cleanup effect to re-enable scrolling if component unmounts during drag
  useEffect(() => {
    return () => {
      document.body.style.overflow = "";
    };
  }, []);

  const handleEditSetlist = async (updatedSetlist: Partial<Setlist>) => {
    if (!setlist) return;
    try {
      await updateSetlist({
        id: setlist.id,
        payload: { name: updatedSetlist.name, date: updatedSetlist.date },
      });
      setIsEditingMetadata(false);
      toast.success("Setlist updated");
    } catch {
      toast.error("Couldn't save the setlist. Try again.");
    }
  };

  // Rethrows so the dialog stays open with what was typed.
  const handleSaveSong = useCallback(
    async (setlistSongId: string, changes: SetlistSongChanges) => {
      if (!setlist) return;
      try {
        await updateSetlistSong({ id: setlist.id, setlistSongId, changes });

        const songId = setlist.songs.find((song) => song.id === setlistSongId)?.songId;

        // The person who changes a key does not need to be told that it changed.
        if (songId && changes.key) {
          markKeySeen(songId, changes.key);
        }

        toast.success("Song saved");
      } catch (error) {
        showSaveError(error, "Couldn't save the song. Try again.");
        throw error;
      }
    },
    [setlist, updateSetlistSong, markKeySeen]
  );

  // Rethrows so the dialog stays open and does not report the song as added.
  const handleAddNewSong = useCallback(
    async (newSong: SetlistSong) => {
      if (!setlist) return;
      try {
        await updateSetlistSongs({
          id: setlist.id,
          change: (setlistSongs) => [
            ...setlistSongs,
            { ...newSong, order: setlistSongs.length + 1 },
          ],
        });
      } catch (error) {
        showSaveError(error, "Couldn't add the song. Try again.");
        throw error;
      }
    },
    [setlist, updateSetlistSongs]
  );

  const handleRemoveSong = useCallback(
    async (songId: string) => {
      if (!setlist) return;
      try {
        await updateSetlistSongs({
          id: setlist.id,
          change: (setlistSongs) =>
            withListOrder(setlistSongs.filter((s) => s.id !== songId)),
        });
        toast.success("Song removed");
      } catch (error) {
        showSaveError(error, "Error removing song");
      }
    },
    [setlist, updateSetlistSongs]
  );

  const handleReorderSong = useCallback(
    async (songId: string, direction: "up" | "down") => {
      if (!setlist) return;
      const songIndex = setlist.songs.findIndex((s) => s.id === songId);
      if (songIndex === -1) return;
      const newIndex = direction === "up" ? songIndex - 1 : songIndex + 1;
      if (newIndex < 0 || newIndex >= setlist.songs.length) return;

      try {
        await updateSetlistSongs({
          id: setlist.id,
          change: (setlistSongs) => moveSong(setlistSongs, songId, direction),
        });
      } catch (error) {
        showSaveError(error, "Error updating song order");
      }
    },
    [setlist, updateSetlistSongs]
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    setActiveId(event.active.id as string);
    // Prevent body scrolling during drag on mobile
    document.body.style.overflow = "hidden";
  }, []);

  const handleDragEnd = useCallback(
    async (event: DragEndEvent) => {
      const { active, over } = event;

      if (over && active.id !== over.id && setlist) {
        const songIndex = setlist.songs.findIndex(
          (song) => song.id === active.id
        );
        const isAlreadyThere =
          over.id === "end-drop-zone" && songIndex === setlist.songs.length - 1;

        if (!isAlreadyThere) {
          try {
            await updateSetlistSongs({
              id: setlist.id,
              change: (setlistSongs) =>
                dropSong(setlistSongs, String(active.id), String(over.id)),
            });
          } catch (error) {
            showSaveError(error, "Error reordering songs");
          }
        }
      }
      setActiveId(null);
      // Re-enable body scrolling after drag
      document.body.style.overflow = "";
    },
    [setlist, updateSetlistSongs]
  );

  const handleDragCancel = useCallback(() => {
    setActiveId(null);
    // Re-enable body scrolling if drag is cancelled
    document.body.style.overflow = "";
  }, []);

  const handleSaveNotesInViewer = useCallback(
    async (songId: string, notes: string) => {
      const setlistSong = setlist?.songs.find((song) => song.songId === songId);
      if (!setlist || !setlistSong) return;
      try {
        await updateSetlistSong({
          id: setlist.id,
          setlistSongId: setlistSong.id,
          changes: { notes },
        });
        toast.success("Notes saved");
      } catch (error) {
        showSaveError(error, "Failed to save notes");
      }
    },
    [setlist, updateSetlistSong]
  );

  // Memoize callbacks passed to child components
  const handleShowCarousel = useCallback((open: boolean) => {
    setShowCarousel(open);
  }, []);

  const handleCloseEditDialog = useCallback(
    (isOpen: boolean) => {
      if (isOpen) {
        return;
      }

      setEditingSong(null);

      if (teamKeyEdit) {
        setTeamKeyEdit(undefined);
        // Radix leaves the page unclickable when one dialog opens in the same tick another one closes.
        setTimeout(() => {
          setViewerSongId(teamKeyEdit.songId);
          setShowCarousel(true);
        }, 0);
      }
    },
    [teamKeyEdit]
  );

  const handleShowAddModal = useCallback(() => {
    setShowAddSongModal(true);
  }, []);

  const handleShowEditMetadata = useCallback(() => {
    setIsEditingMetadata(true);
  }, []);

  // Memoize arrays passed as props to prevent unnecessary re-renders
  const sortableItems = useMemo(
    () => [...(setlist?.songs.map((song) => song.id) ?? []), "end-drop-zone"],
    [setlist?.songs]
  );

  const setlistArray = useMemo(() => (setlist ? [setlist] : []), [setlist]);

  const emptySetlist = useMemo<Setlist>(
    () => ({ id: '', name: '', date: new Date().toISOString(), songs: [], createdAt: '', updatedAt: '' }),
    []
  );
  const readiness = useSetlistReadiness(setlist ?? emptySetlist);

  const hasNoChart = Array.from(readiness.rowsBySetlistSongId.values()).every(
    (row) => row.readiness.kind === 'no-key' || row.readiness.kind === 'no-chart'
  );
  const chartsDisabled =
    hasNoChart || isFileSlidesLoading || flattenedSlides.length === 0;

  /** Goes through the charts that have chords to check, from the given song on. */
  const handleCheckChords = useCallback((songId?: string) => {
    const charts = listChartsToCheck(setlistSongsRef.current ?? []);
    const start = Math.max(0, charts.findIndex((chart) => chart.songId === songId));

    setCheckPosition(0);
    setChartsToCheck([...charts.slice(start), ...charts.slice(0, start)]);
  }, []);

  const handleCloseCheck = useCallback(() => setChartsToCheck([]), []);

  /** Opens the first song that can't be played yet. */
  const handleResolveFirst = () => {
    setEditingSong(
      setlist?.songs.find(({ id: setlistSongId }) => {
        const row = readiness.rowsBySetlistSongId.get(setlistSongId);

        return row && isBlocked(row.readiness);
      }) ?? null
    );
  };

  const handleOpenCharts = useCallback(() => {
    setViewerSongId(undefined);
    setShowCarousel(true);
  }, []);

  const handleResolveBlocker = useCallback(
    (setlistSongId: string, target: 'pick-key' | 'add-chart') => {
      const found =
        setlist?.songs.find(
          (setlistSong) => setlistSong.id === setlistSongId
        ) ?? null;

      if (!found) {
        return;
      }

      // `target` reserved for a future dialog anchor; opening the dialog at the
      // song is sufficient for Phase A.
      void target;
      setEditingSong(found);
    },
    [setlist]
  );

  // Show loading only if no cached data
  if (!setlist && isLoading) {
    return (
      <div className="flex flex-col">
        <Header title="Setlist" />
        <main className="flex-1 bg-surface-base">
          <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
            <Skeleton className="h-3 w-32 mb-6" />
            <Skeleton className="h-6 w-64 mb-2" />
            <Skeleton className="h-4 w-40 mb-8" />
            <Skeleton className="h-px w-full mb-4" />
            <Skeleton className="h-12 w-full mb-1" />
            <Skeleton className="h-12 w-full mb-1" />
            <Skeleton className="h-12 w-full mb-1" />
            <Skeleton className="h-12 w-full" />
          </div>
        </main>
      </div>
    );
  }

  if (!setlist) {
    return null;
  }

  return (
    <div className="flex flex-col">
      <Header
        title={setlist.name}
        subtitle={[
          setlist.date ? formatDayWithYear(new Date(setlist.date), "EEEE, MMMM d") : null,
          readiness.summary.countdown
            ? renderCountdown(readiness.summary.countdown)
            : null,
        ]
          .filter(Boolean)
          .join(" · ")}
        back={{ to: "/setlists", label: "Setlists" }}
      >
        <Button
          // Only one button on the page is the next thing to do.
          variant={
            getNextStep(readiness.summary) === "open-charts" && !chartsDisabled
              ? "default"
              : "outline"
          }
          className="hidden md:inline-flex"
          onClick={handleOpenCharts}
          disabled={chartsDisabled}
        >
          Open charts
        </Button>
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              onClick={handleShowEditMetadata}
              aria-label="Edit setlist"
            >
              <EditIcon className="h-3.5 w-3.5" strokeWidth={1.75} />
            </Button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Edit setlist</TooltipContent>
        </Tooltip>
      </Header>

      {showCarousel ? (
        <FileViewer
          isOpen={showCarousel}
          onOpenChange={handleShowCarousel}
          slides={flattenedSlides}
          initialSongId={viewerSongId}
          onPdfPageCountDiscovered={handlePdfPageCountDiscovered}
          setlistId={setlist.id}
          keys={viewerKeys}
        />
      ) : null}

      <AddSongDialog
        isOpen={showAddSongModal}
        onOpenChange={setShowAddSongModal}
        setlist={setlist}
        songsNotInSetlist={songsNotInSetlist}
        onSongAdded={handleAddNewSong}
        onCheckChords={handleCheckChords}
        setlists={setlistArray}
      />

      <EditSongDialog
        editingSong={editingSong}
        suggestedKey={teamKeyEdit?.suggestedKey}
        onOpenChange={handleCloseEditDialog}
        onSave={handleSaveSong}
      />

      {chartToCheck ? (
        <SetlistChordCheck
          song={chartToCheck.setlistSong.song}
          file={chartToCheck.file}
          teamKey={chartToCheck.setlistSong.key ?? ""}
          progress={
            remainingCharts.length > 1
              ? `${remainingCharts.indexOf(chartToCheck) + 1} of ${remainingCharts.length}`
              : undefined
          }
          onNext={
            nextChartToCheck ? () => setCheckPosition(nextChartToCheck.position) : undefined
          }
          onClose={handleCloseCheck}
        />
      ) : null}

      <SetlistForm
        open={isEditingMetadata}
        onOpenChange={setIsEditingMetadata}
        setlist={setlist}
        onSubmit={handleEditSetlist}
      />

      <main className="flex-1 bg-surface-base">
        <div className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-8 sm:py-10">
          <SetlistStatusStrip
            summary={readiness.summary}
            onOpenCharts={handleOpenCharts}
            chartsDisabled={chartsDisabled}
            onAddSong={handleShowAddModal}
            onCheckChords={() => handleCheckChords()}
            onResolveFirst={handleResolveFirst}
          />

          <div className="mt-3">
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={handleDragEnd}
            onDragStart={handleDragStart}
            onDragCancel={handleDragCancel}
          >
            <SortableContext
              items={sortableItems}
              strategy={verticalListSortingStrategy}
            >
              <SetlistSongList
                songs={setlist.songs}
                onReorder={handleReorderSong}
                onEdit={setEditingSong}
                onRemove={handleRemoveSong}
                onAdd={handleShowAddModal}
                rowsBySetlistSongId={readiness.rowsBySetlistSongId}
                keyChangeNotices={changeNotices}
                ownCharts={ownCharts}
                onUseTeamKey={handleUseTeamKey}
                onCheckChords={handleCheckChords}
                onResolveBlocker={handleResolveBlocker}
              />
            </SortableContext>

            <DragOverlay>
              {activeId ? (
                <DragPreview songId={activeId} setlist={setlist} />
              ) : null}
            </DragOverlay>
          </DndContext>
          </div>
        </div>
      </main>

      <OneTouchSongs onSaveNotes={handleSaveNotesInViewer} asFloatingButton />
    </div>
  );
}
