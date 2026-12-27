import { useEffect, useMemo, useState } from "react";
import { FileIcon } from "lucide-react";
import { useGetSignedSongFileUrls } from "@/api/songs/files";
import { ChartPage } from "@/components/charts/chart-page";
import { ChartChordEditor } from "@/components/charts/chords/chart-chord-editor";
import { ChartNoticeLine } from "@/components/charts/chords/chart-notice-line";
import { ChordLayer } from "@/components/charts/chords/chord-layer";
import { ReadingSweep } from "@/components/charts/chords/reading-sweep";
import { PageKeyDialog } from "@/components/songs/page-key-dialog";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { useFollowReadings, useReadAhead } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { isMovable, listChartsToReadAhead } from "@/lib/chords/chart-key";
import { isImage, isPDF } from "@/lib/utils";
import type { Song, SongFile } from "@/types";

interface FileSectionProps {
  selectedSong: Pick<Song, "id" | "title" | "files" | "keyedFiles">;
  selectedKey: string;
}

const PREVIEW_WIDTH = 240;

/** Shows the chart a key will open, moved to that key when it was written in another, or an uploader when the song has none. */
function FileSection({ selectedSong, selectedKey }: FileSectionProps) {
  const [showUploader, setShowUploader] = useState(false);
  const [checkedId, setCheckedId] = useState<string>();
  const [fileIdToSetKey, setFileIdToSetKey] = useState<string>();
  const { pick, readingsByFileId, noticedChart, notice } = useSongNotice(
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
  const checked = files.find(({ id }) => id === checkedId);
  const fileToSetKey = files.find(({ id }) => id === fileIdToSetKey);

  return (
    <div className="flex flex-col gap-2">
      {/* Waiting is said beside the key, so the chart does not move when it is over. */}
      {noticedChart && notice && !notice.wait ? (
        <ChartNoticeLine
          isNarrow
          notice={notice}
          chart={noticedChart}
          unread={unread}
          onCheck={() => setCheckedId(noticedChart.id)}
          onPickPageKey={() => setFileIdToSetKey(noticedChart.id)}
        />
      ) : null}

      <div className="flex items-center justify-between gap-2">
        <Label>Chart</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowUploader((isShown) => !isShown)}
        >
          {showUploader ? "Cancel" : "Add another"}
        </Button>
      </div>

      {hasPreview && url ? (
        <div className="flex max-h-60 justify-center overflow-y-auto rounded-md border border-hairline bg-surface-sunken p-2">
          <ChartPage
            name={file.name}
            url={url}
            pdfWidth={PREVIEW_WIDTH}
            imageClassName="h-auto max-w-full rounded-sm"
          >
            {chords && !isWrongKey && isMovable(file) ? (
              <ChordLayer chords={chords} shift={shift} />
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

      {showUploader ? (
        <SongFileUploader
          songId={selectedSong.id}
          onUploadComplete={() => setShowUploader(false)}
        />
      ) : null}

      {checked && urlsByPath[checked.path] ? (
        <ChartChordEditor
          file={checked}
          url={urlsByPath[checked.path] as string}
          shift={shift}
          songTitle={selectedSong.title}
          onClose={() => setCheckedId(undefined)}
        />
      ) : null}

      {fileToSetKey ? (
        <PageKeyDialog file={fileToSetKey} onClose={() => setFileIdToSetKey(undefined)} />
      ) : null}
    </div>
  );
}

export { FileSection };
