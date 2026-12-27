import { useEffect, useMemo, useRef, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { signSongFilePath } from "@/lib/storage";
import { useGetChartReadings } from "@/api/chart-readings/get";
import { useFollowReadings, useReadingsInProgress } from "@/hooks/use-read-charts";
import {
  groupChartsByKey,
  isReadingStatus,
  listCharts,
  listChartsToReadAhead,
  pickCharts,
} from "@/lib/chords/chart-key";
import type { ChartPick } from "@/lib/chords/chart-key";
import {
  Song,
  SlideItem,
  FileWithUrl,
  SongFile,
} from "@/types";
import { isImage, isPDF } from "@/lib/utils";

interface UseFileSlidesOptions {
  songs: Song[];
  songFilter?: (song: Song) => boolean;
  keyResolver?: (song: Song) => string;
  notesResolver?: (song: Song) => string;
  sectionOrderResolver?: (song: Song) => Song["defaultSectionOrder"];
  songOrderer?: (songs: Song[]) => Song[];
  /** Names the charts to show whatever key they are in, for a viewer that opens one chart. */
  fileFilter?: (file: SongFile) => boolean;
}

/** Picks the charts to show for a song: the named ones as uploaded, else the ones for the resolved key. */
function pickSlideCharts(
  song: Song,
  key: string,
  fileFilter: UseFileSlidesOptions["fileFilter"]
): ChartPick {
  return fileFilter
    ? { files: listCharts(song).filter(fileFilter), isWrongKey: false }
    : pickCharts(song, key);
}

// Safer signing that properly handles special characters in path segments (e.g., "#")
const getSignedUrl = async (filePath: string): Promise<string> =>
  signSongFilePath(filePath, 3600);

export function useFileSlides({
  songs,
  songFilter,
  keyResolver = () => "",
  notesResolver = () => "",
  sectionOrderResolver = () => undefined,
  songOrderer,
  fileFilter,
}: UseFileSlidesOptions) {
  const [numPages, setNumPages] = useState<Record<string, number>>({});
  const inProgress = useReadingsInProgress();

  // Process songs to get file list
  const processedFiles = useMemo(() => {
    // If no filter is provided, do not process any songs to avoid eager fetching
    // of signed URLs for every song on initial render.
    let filteredSongs = songFilter ? songs.filter(songFilter) : [];

    // Apply custom ordering if provided
    if (songOrderer) {
      filteredSongs = songOrderer(filteredSongs);
    }

    const fileList: Array<{
      file: SongFile;
      song: Song;
      key: string;
      pick: ChartPick;
      notes?: string;
      sectionOrder?: Song["defaultSectionOrder"];
    }> = [];

    for (const song of filteredSongs) {
      const key = keyResolver(song);
      const pick = pickSlideCharts(song, key, fileFilter);
      const notes = notesResolver(song);
      const sectionOrder = sectionOrderResolver(song);

      for (const file of pick.files) {
        fileList.push({ file, song, key, pick, notes, sectionOrder });
      }
    }

    return fileList;
  }, [
    songs,
    songFilter,
    keyResolver,
    notesResolver,
    sectionOrderResolver,
    songOrderer,
    fileFilter,
  ]);

  const { readingsByFileId, isFetching: isFetchingChords } = useGetChartReadings({
    songFileIds: processedFiles.flatMap(({ file }) => (file.reading ? [file.id] : [])),
  });

  useFollowReadings(useMemo(() => processedFiles.map(({ file }) => file), [processedFiles]));

  // Use TanStack Query to fetch signed URLs for all files
  const queries = useQueries({
    queries: processedFiles.map(({ file }) => ({
      queryKey: ["signed-url", file.path] as const,
      queryFn: () => getSignedUrl(file.path),
      // Keep cached for most of 8-hour expiry, refresh 10 minutes before expiry
      staleTime: (8 * 60 * 60 - 10 * 60) * 1000, // 7h 50m
      gcTime: 9 * 60 * 60 * 1000, // 9 hours - longer than expiry
      retry: 2,
      retryDelay: 1000,
      refetchOnWindowFocus: false,
      enabled: !!file.path,
    })),
  });

  // Combine query results with file data
  const shownFilesRef = useRef<FileWithUrl[]>([]);
  const files: FileWithUrl[] = useMemo(() => {
    const result: FileWithUrl[] = [];
    const isLinked = processedFiles.map((_processed, index) => Boolean(queries[index].data));
    const waitingSongIds = new Set(
      processedFiles
        .filter(
          ({ song }, index) =>
            !isLinked[index] &&
            !processedFiles.some((other, otherIndex) => other.song === song && isLinked[otherIndex]),
        )
        .map(({ song }) => song.id),
    );
    const heldSongIds = new Set<string>();

    processedFiles.forEach(
      ({ file, song, key, pick, notes, sectionOrder }, index) => {
        const query = queries[index];

        // A chart in a new key can take a moment to arrive, or never does without a connection. Without the old one the viewer would jump to the next song.
        if (waitingSongIds.has(song.id) && !heldSongIds.has(song.id)) {
          heldSongIds.add(song.id);
          result.push(...shownFilesRef.current.filter(({ song_id: songId }) => songId === song.id));
        }

        if (query.data) {
          result.push({
            ...file,
            url: query.data,
            songTitle: song.title,
            songArtist: song.artist,
            id: file.id || `temp-${file.path}`,
            created_at: file.createdAt || new Date().toISOString(),
            song_id: song.id,
            keyInfo: key,
            shift: pick.shift,
            isWrongKey: pick.isWrongKey,
            isReadingChords: pick.files.some(
              (chart) =>
                isReadingStatus(chart) ||
                inProgress.some(({ songFileId }) => songFileId === chart.id)
            ),
            charts: pick.files,
            unreadCharts: pick.unread,
            chartsToReadAhead: listChartsToReadAhead(song),
            uploadedKeys: groupChartsByKey(song).map((group) => group.key),
            chordPages: readingsByFileId.get(file.id)?.pages,
            isLoadingChords:
              Boolean(pick.shift) && isFetchingChords && !readingsByFileId.has(file.id),
            hasLoadFailed:
              Boolean(pick.shift) && !isFetchingChords && !readingsByFileId.has(file.id),
            notes,
            sectionOrder,
          });
        }
      }
    );

    return result;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [processedFiles, queries.map((q) => q.data).join(","), readingsByFileId, isFetchingChords, inProgress]);

  useEffect(() => {
    shownFilesRef.current = files;
  }, [files]);

  // Create slides from files
  const flattenedSlides = useMemo(() => {
    const slides: SlideItem[] = [];

    files.forEach((file) => {
      if (isImage(file.name)) {
        slides.push({
          ...file,
          type: "image",
          key: file.path,
          notes: file.notes,
          sectionOrder: file.sectionOrder,
        });
      } else if (isPDF(file.name)) {
        const num = numPages[file.path] || 1;
        for (let i = 1; i <= num; i++) {
          const isMultiPage = num > 1;
          const songTitle = isMultiPage
            ? `${file.name} - Page ${i} of ${num}`
            : file.name;
          slides.push({
            ...file,
            songTitle,
            type: "pdf",
            pageNumber: i,
            key: `${file.path}__page_${i}`,
            notes: file.notes,
            sectionOrder: file.sectionOrder,
          });
        }
      }
    });

    return slides;
  }, [files, numPages]);

  // Calculate loading state
  const isLoading = queries.some((query) => query.isLoading);

  return {
    flattenedSlides,
    numPages,
    setNumPages,
    isLoading,
  };
}
