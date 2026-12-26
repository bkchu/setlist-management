import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useSettings } from "@/hooks/use-settings";
import { useSongs } from "@/hooks/use-songs";
import { useFileSlides } from "@/hooks/use-file-slides";
import { useReadCharts } from "@/hooks/use-read-charts";
import { cn } from "@/lib/utils";
import { groupChartsByKey, listCharts, pickCharts } from "@/lib/chords/chart-key";
import type { Song } from "@/types";
import { StarIcon } from "lucide-react";
import { useState, useEffect, useCallback, useMemo } from "react";
import { useNavigate } from "@tanstack/react-router";
import { FileViewer } from "@/components/setlists/FileViewer";
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
  CommandEmpty,
} from "@/components/ui/command";
import { KeyPickerContent } from "@/components/songs/key-picker";

interface QuickAccessSongsProps {
  onSongSelect?: (songId: string) => void;
  onSaveNotes?: (songId: string, notes: string) => void;
  className?: string;
  asFloatingButton?: boolean;
}

const NO_CHANGES: ReadonlyMap<string, string> = new Map();
const showEveryChart = () => true;

export function OneTouchSongs({
  onSongSelect,
  onSaveNotes,
  className,
  asFloatingButton = false,
}: QuickAccessSongsProps) {
  const { settings } = useSettings();
  const { songs } = useSongs();
  const navigate = useNavigate();
  const [showFileViewer, setShowFileViewer] = useState(false);
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [isKeyPickerOpen, setIsKeyPickerOpen] = useState(false);
  const [anchorSongId, setAnchorSongId] = useState<string | null>(null);
  const [isPopoverOpen, setIsPopoverOpen] = useState(false);

  // Get the actual song objects for the quick access songs
  const quickAccessSongs = settings.oneTouchSongs.songIds
    .map((id) => songs.find((song) => song.id === id))
    .filter((song) => song !== undefined) as Song[];

  // Memoize the filter and resolver functions to prevent infinite loops
  const songFilter = useCallback(
    (song: Song) => song.id === selectedSongId,
    [selectedSongId]
  );

  const keyResolver = useCallback(() => selectedKey ?? "", [selectedKey]);

  const sectionOrderResolver = useCallback(
    (song: Song) => song.defaultSectionOrder,
    []
  );

  // Get slides for the selected song
  const { flattenedSlides, isLoading, setNumPages } = useFileSlides({
    songs,
    songFilter: selectedSongId ? songFilter : undefined,
    keyResolver,
    sectionOrderResolver,
    // A chart whose key nobody knows yet can only be shown as it was uploaded.
    fileFilter: selectedKey ? undefined : showEveryChart,
  });

  const readCharts = useReadCharts();
  const viewerKeys = useMemo(
    () => ({
      teamKeys: {},
      changeNotices: NO_CHANGES,
      onSongShown: () => undefined,
      onPickKey: (songId: string, key: string | undefined) => {
        const song = songs.find((candidate) => candidate.id === songId);

        if (key && song) {
          setSelectedKey(key);
          readCharts(pickCharts(song, key).unread ?? []);
        }
      },
    }),
    [songs, readCharts]
  );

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

  // Handle case when no files are available - navigate to song page
  useEffect(() => {
    if (
      selectedSongId &&
      !isLoading &&
      flattenedSlides.length === 0 &&
      showFileViewer
    ) {
      setShowFileViewer(false);
      setSelectedSongId(null);
      navigate({ to: "/song/$id", params: { id: selectedSongId } });
    }
  }, [
    selectedSongId,
    isLoading,
    flattenedSlides.length,
    showFileViewer,
    navigate,
  ]);

  if (quickAccessSongs.length === 0) {
    return null;
  }

  const openSong = (songId: string, key: string | null) => {
    setSelectedKey(key);
    setSelectedSongId(songId);
    setShowFileViewer(true);
  };

  const handleSongClick = (song: Song) => {
    if (onSongSelect) {
      onSongSelect(song.id);
      return;
    }

    if (listCharts(song).length === 0) {
      navigate({ to: "/song/$id", params: { id: song.id } });
      return;
    }

    const groups = groupChartsByKey(song);

    if (groups.length > 1) {
      setAnchorSongId(song.id);
      setIsKeyPickerOpen(true);
      return;
    }

    openSong(song.id, groups[0]?.key ?? null);
  };

  const handleFileViewerClose = () => {
    setShowFileViewer(false);
    setSelectedSongId(null);
    setSelectedKey(null);
    setIsKeyPickerOpen(false);
    setAnchorSongId(null);
  };

  const handleSaveNotesInViewer = async (songId: string, notes: string) => {
    if (onSaveNotes) {
      onSaveNotes(songId, notes);
    }
  };

  // Popover content with Command list and inline key selection
  const songListContent = (
    <div>
      <Command>
        <CommandList>
          <CommandEmpty>No favorites yet.</CommandEmpty>
          <CommandGroup heading="Quick Access Songs">
            {quickAccessSongs.map((song) => {
              const keys = groupChartsByKey(song).map(({ key, files }) => ({
                name: key,
                count: files.length,
              }));
              const hasMultipleKeys = keys.length > 1;
              return (
                <CommandItem
                  key={song.id}
                  value={`${song.title} ${song.artist || ""}`}
                  onSelect={() => handleSongClick(song)}
                >
                  <div className="flex flex-col items-start min-w-0">
                    <span className="text-sm font-medium truncate">
                      {song.title}
                    </span>
                    {song.artist && (
                      <span className="text-xs text-muted-foreground truncate w-full">
                        {song.artist}
                      </span>
                    )}
                    {hasMultipleKeys &&
                      anchorSongId === song.id &&
                      isKeyPickerOpen && (
                        <div className="mt-2 w-full">
                          <KeyPickerContent
                            songTitle={song.title}
                            keys={keys}
                            onSelect={(key) => {
                              openSong(song.id, key);
                              setIsKeyPickerOpen(false);
                              setAnchorSongId(null);
                              setIsPopoverOpen(false);
                            }}
                          />
                        </div>
                      )}
                  </div>
                </CommandItem>
              );
            })}
          </CommandGroup>
        </CommandList>
      </Command>
    </div>
  );

  // Anchored quick-access button: hairline rectangle, no scale, no glow.
  // Mobile sits above bottom nav; desktop pinned to viewport corner.
  if (asFloatingButton) {
    return (
      <>
        <Popover open={isPopoverOpen} onOpenChange={setIsPopoverOpen}>
          <PopoverTrigger asChild>
            <button
              className={cn(
                "fixed right-4 bottom-20 md:bottom-4 z-40",
                "inline-flex items-center gap-2 h-8 px-3",
                "rounded-md border border-hairline bg-surface-overlay",
                "text-title text-fg shadow-ambient-low",
                "transition-colors duration-fast ease-out-quart",
                "hover:bg-surface-elevated hover:border-hairline-strong",
                "focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-base",
                className
              )}
              aria-label="Quick access songs"
            >
              <StarIcon
                className="h-3.5 w-3.5 text-honey"
                strokeWidth={1.75}
                fill="currentColor"
              />
              <span>Quick access</span>
            </button>
          </PopoverTrigger>
          <PopoverContent side="top" align="end" className="p-0">
            {songListContent}
          </PopoverContent>
        </Popover>

        {showFileViewer && (
          <FileViewer
            isOpen={showFileViewer}
            onOpenChange={handleFileViewerClose}
            slides={flattenedSlides}
            keys={viewerKeys}
            onSaveNotes={handleSaveNotesInViewer}
            onPdfPageCountDiscovered={handlePdfPageCountDiscovered}
          />
        )}
      </>
    );
  }

  // Original inline version (for backwards compatibility if needed)

  return (
    <>
      <div className={cn("border rounded-md overflow-hidden", className)}>
        <div className="flex items-center justify-between p-2 bg-muted/50 cursor-pointer">
          <div className="flex items-center gap-2">
            <StarIcon className="h-4 w-4 text-yellow-500" />
            <span className="text-sm font-medium">Quick Access Songs</span>
          </div>
        </div>

        <div className="p-2">{songListContent}</div>
      </div>

      {/* File Viewer - Same as setlist page */}
      {showFileViewer && (
        <FileViewer
          isOpen={showFileViewer}
          onOpenChange={handleFileViewerClose}
          slides={flattenedSlides}
          keys={viewerKeys}
          onSaveNotes={handleSaveNotesInViewer}
          onPdfPageCountDiscovered={handlePdfPageCountDiscovered}
        />
      )}
    </>
  );
}
