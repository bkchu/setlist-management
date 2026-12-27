import { useEffect } from "react";
import { toast } from "sonner";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import { useIsOnline } from "@/hooks/use-is-online";
import { pickCharts } from "@/lib/chords/chart-key";
import type { Song, SongFile } from "@/types";

interface SetlistChordCheckProps {
  song: Pick<Song, "title" | "files" | "keyedFiles">;
  /** The chart to ask about. */
  file: SongFile;
  /** The key the team plays the song in. */
  teamKey: string;
  /** Says which of several charts this is. */
  progress?: string;
  /** Goes on to the next chart; missing on the last one. */
  onNext?: () => void;
  onClose: () => void;
}

/** Asks about the unsure chords on a setlist song's chart, right from the setlist. */
function SetlistChordCheck({
  song,
  file,
  teamKey,
  progress,
  onNext,
  onClose,
}: SetlistChordCheckProps) {
  const isOnline = useIsOnline();
  const { urlsByPath, results } = useGetSignedSongFileUrls({
    paths: [file.path],
    versions: [file.updatedAt],
  });
  const url = urlsByPath[file.path];
  const cannotOpen = !url && (!isOnline || results.some(({ isError }) => isError));

  // Without this a tap on Check would do nothing at all.
  useEffect(() => {
    if (cannotOpen) {
      toast.error(
        isOnline
          ? `Couldn't open the chart for ${song.title}. Try again.`
          : "You're offline. Check the chords once you're back.",
      );
      onClose();
    }
  }, [cannotOpen, isOnline, song.title, onClose]);

  return url ? (
    <ChartChordEditor
      // Answers and places belong to one chart.
      key={file.id}
      file={file}
      url={url}
      songTitle={song.title}
      progress={progress}
      shift={pickCharts(song, teamKey).shift}
      onNext={onNext}
      onClose={onClose}
    />
  ) : null;
}

export { SetlistChordCheck };
