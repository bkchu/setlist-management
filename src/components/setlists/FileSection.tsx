import { useEffect, useState } from "react";
import { Link } from "@tanstack/react-router";
import { FileIcon, Loader2Icon } from "lucide-react";
import { useGetChartReadings } from "@/api/chart-readings/get";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import { ChartPage } from "@/components/charts/chart-page";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useReadCharts, useReadingChartIds } from "@/hooks/use-read-charts";
import { describeFixedKey, describeReadingForKey, describeWrongKey } from "@/lib/chords/chart-copy";
import { pickCharts } from "@/lib/chords/chart-key";
import { isImage, isPDF } from "@/lib/utils";
import type { Song, SongFile } from "@/types";

interface FileSectionProps {
  selectedSong: Pick<Song, "id" | "files" | "keyedFiles">;
  selectedKey: string;
}

const PREVIEW_WIDTH = 240;

/** Shows the chart a key will open, moved to that key when it was written in another, or an uploader when the song has none. */
function FileSection({ selectedSong, selectedKey }: FileSectionProps) {
  const [showUploader, setShowUploader] = useState(false);
  const readCharts = useReadCharts();
  const readingIds = useReadingChartIds();
  const { files, shift, isWrongKey, unread = [] } = pickCharts(selectedSong, selectedKey);
  const file: SongFile | undefined = files[0];
  const { urlsByPath } = useGetSignedSongFileUrls({
    paths: file ? [file.path] : [],
    versions: [file?.updatedAt],
  });
  const { readingsByFileId } = useGetChartReadings({ songFileIds: file?.reading ? [file.id] : [] });
  const chords = file ? readingsByFileId.get(file.id)?.pages[0]?.chords : undefined;
  const url = file ? urlsByPath[file.path] : undefined;

  useEffect(() => {
    setShowUploader(false);
  }, [selectedSong.id, selectedKey]);

  if (!selectedKey) {
    return <p className="text-label text-fg-muted">Pick the key for this setlist.</p>;
  }

  if (!file) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-coral">No chart yet. Upload one in any key.</p>
        <SongFileUploader songId={selectedSong.id} onUploadComplete={() => undefined} />
      </div>
    );
  }

  const isReading = files.some(
    ({ id, reading }) => reading?.status === "reading" || readingIds.includes(id),
  );
  const hasPreview = Boolean(url) && (isImage(file.name) || isPDF(file.name));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label>{isWrongKey ? "Chart" : `Chart in ${selectedKey}`}</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowUploader((isShown) => !isShown)}
        >
          {showUploader ? "Cancel" : "Add another"}
        </Button>
      </div>

      {shift ? (
        <p className="text-label text-fg-muted">The chart was uploaded in {shift.from}.</p>
      ) : null}

      {isWrongKey && isReading ? (
        <p role="status" className="flex items-center gap-2 text-label text-fg-muted">
          <Loader2Icon className="h-3 w-3 animate-spin" strokeWidth={1.75} />
          {describeReadingForKey(selectedKey)}
        </p>
      ) : null}

      {isWrongKey && !isReading && unread.length > 0 ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-label text-coral">{describeWrongKey(selectedKey, file.musicalKey)}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => readCharts(unread)}>
            Show in {selectedKey}
          </Button>
        </div>
      ) : null}

      {isWrongKey && !isReading && unread.length === 0 ? (
        <p className="text-label text-coral">
          {describeWrongKey(selectedKey, file.musicalKey)} {describeFixedKey(file)}{" "}
          <Link
            to="/song/$id"
            params={{ id: selectedSong.id }}
            className="text-honey hover:underline"
          >
            Open song
          </Link>
        </p>
      ) : null}

      {hasPreview && url ? (
        <div className="flex max-h-60 justify-center overflow-y-auto rounded-md border border-hairline bg-surface-sunken p-2">
          <ChartPage
            name={file.name}
            url={url}
            pdfWidth={PREVIEW_WIDTH}
            imageClassName="h-auto max-w-full rounded-sm"
          >
            {chords && !isWrongKey ? <ChordLayer chords={chords} shift={shift} /> : null}
          </ChartPage>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-hairline px-3 py-2.5 text-body text-fg">
          <FileIcon className="h-4 w-4 shrink-0 text-fg-dim" strokeWidth={1.75} />
          <span className="truncate">{file.name}</span>
        </div>
      )}

      {showUploader ? (
        <SongFileUploader
          songId={selectedSong.id}
          onUploadComplete={() => setShowUploader(false)}
        />
      ) : null}
    </div>
  );
}

export { FileSection };
