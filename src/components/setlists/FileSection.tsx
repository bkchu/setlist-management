import { useEffect, useMemo, useState } from "react";
import { FileIcon } from "lucide-react";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import { ChartPage } from "@/components/charts/chart-page";
import { ChartNoticeLine } from "@/components/charts/chords/chart-notice-line";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import { ReadingSweep } from "@/components/charts/chords/reading-sweep";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useFollowReadings, useReadAhead } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { isMovable, listChartsToReadAhead } from "@/lib/chords/chart-key";
import { countDoubts } from "@/lib/chords/chart-notice";
import { isImage, isPDF } from "@/lib/utils";
import type { Song, SongFile } from "@/types";

interface FileSectionProps {
  selectedSong: Pick<Song, "id" | "title" | "files" | "keyedFiles">;
  selectedKey: string;
  /** Called with the key of a chart that can't change, when the team is to play in that one instead. */
  onPickKey: (key: string) => void;
}

const PREVIEW_WIDTH = 240;

/** Shows the chart a key will open, moved to that key when it was written in another, or an uploader when the song has none. */
function FileSection({ selectedSong, selectedKey, onPickKey }: FileSectionProps) {
  const [showUploader, setShowUploader] = useState(false);
  const { pick, readingsByFileId, notice } = useSongNotice(
    selectedSong,
    selectedKey,
  );
  const { files, shift, isWrongKey, unread = [] } = pick;
  const file: SongFile | undefined = files[0];
  const { urlsByPath } = useGetSignedSongFileUrls({
    paths: files.map(({ path }) => path),
    versions: files.map(({ updatedAt }) => updatedAt),
  });
  const chords = file ? readingsByFileId.get(file.id)?.pages[0]?.chords : undefined;
  // The song's row says that some may be wrong; here the picture only shows which chart it is.
  const plainChords = useMemo(
    () => chords?.map((chord) => ({ ...chord, isSure: true })),
    [chords],
  );
  const url = file ? urlsByPath[file.path] : undefined;

  useReadAhead(useMemo(() => listChartsToReadAhead(selectedSong), [selectedSong]));
  useFollowReadings(files);

  useEffect(() => {
    setShowUploader(false);
  }, [selectedSong.id, selectedKey]);

  if (!selectedKey) {
    return <p className="text-body text-fg-muted">Pick a key to see the chart in it.</p>;
  }

  if (!file) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-body text-fg-muted">No chart yet. Upload one in any key.</p>
        <SongFileUploader songId={selectedSong.id} onUploadComplete={() => undefined} />
      </div>
    );
  }

  const hasPreview = Boolean(url) && (isImage(file.name) || isPDF(file.name));
  const stuckKey = notice?.isStuck ? file.musicalKey : undefined;

  return (
    <div className="flex flex-col gap-2">
      {/* Waiting is said beside the key, so the chart does not move when it is over. Doubted chords can wait for the chart itself. */}
      {notice && !notice.wait && countDoubts(notice) === 0 ? (
        <ChartNoticeLine isNarrow notice={notice} unread={unread} />
      ) : null}

      {stuckKey && !showUploader ? (
        <div className="flex flex-wrap gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-auto"
            onClick={() => onPickKey(stuckKey)}
          >
            Change team's key to {stuckKey}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="h-11 flex-auto"
            onClick={() => setShowUploader(true)}
          >
            Add a chart in {selectedKey}
          </Button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <Label>{showUploader ? "Add a chart in any key" : "Chart"}</Label>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setShowUploader((isShown) => !isShown)}
          >
            {showUploader ? "Cancel" : "Add another chart"}
          </Button>
        </div>
      )}

      {showUploader ? (
        <SongFileUploader
          songId={selectedSong.id}
          onUploadComplete={() => setShowUploader(false)}
        />
      ) : null}

      {hasPreview && url ? (
        <div className="flex max-h-60 justify-center overflow-y-auto rounded-md border border-hairline bg-surface-sunken p-2">
          <ChartPage
            name={file.name}
            url={url}
            pdfWidth={PREVIEW_WIDTH}
            imageClassName="h-auto max-w-full rounded-sm"
          >
            {plainChords && !isWrongKey && isMovable(file) ? (
              <ChordLayer chords={plainChords} shift={shift} />
            ) : null}
            {notice?.wait ? <ReadingSweep songFileId={file.id} /> : null}
          </ChartPage>
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-hairline px-3 py-2.5 text-body text-fg">
          <FileIcon className="h-4 w-4 shrink-0 text-fg-dim" strokeWidth={1.75} />
          <span className="truncate">{file.name}</span>
        </div>
      )}
    </div>
  );
}

export { FileSection };
