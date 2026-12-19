import { useCallback, useMemo } from "react";
import { FileViewer } from "@/components/setlists/FileViewer";
import { useFileSlides } from "@/hooks/use-file-slides";
import type { Song, SongFile } from "@/types";

interface ChartMarkupViewerProps {
  song: Song;
  /** The key the chart is filed under on the song. */
  musicalKey: string;
  file: SongFile;
  onClose: () => void;
}

/** Opens one chart of a song in the full viewer with no setlist, so anything drawn on it shows every time. */
function ChartMarkupViewer({ song, musicalKey, file, onClose }: ChartMarkupViewerProps) {
  const songs = useMemo(() => [song], [song]);
  const songFilter = useCallback(() => true, []);
  const keyResolver = useCallback(() => musicalKey, [musicalKey]);
  const fileFilter = useCallback(
    (candidate: SongFile) => candidate.path === file.path,
    [file.path]
  );
  const { flattenedSlides, setNumPages } = useFileSlides({
    songs,
    songFilter,
    keyResolver,
    fileFilter,
  });

  /** Records a PDF's page count so the viewer gets one slide per page. */
  const handlePdfPageCountDiscovered = useCallback(
    (path: string, pageCount: number) => {
      setNumPages((previous) =>
        previous[path] === pageCount ? previous : { ...previous, [path]: pageCount }
      );
    },
    [setNumPages]
  );

  /** Tells the song page when the viewer closes. */
  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) {
        onClose();
      }
    },
    [onClose]
  );

  return (
    <FileViewer
      isOpen
      onOpenChange={handleOpenChange}
      slides={flattenedSlides}
      onPdfPageCountDiscovered={handlePdfPageCountDiscovered}
    />
  );
}

export { ChartMarkupViewer };
