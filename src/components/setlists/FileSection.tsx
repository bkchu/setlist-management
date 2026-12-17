import { useEffect, useState } from "react";
import { FileIcon } from "lucide-react";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { getFilesForKey, Song, SongFile } from "@/types";
import { isImage } from "@/lib/utils";

interface FileSectionProps {
  selectedSong: Song;
  selectedKey: string;
  previewFileUrl: string | null;
  isPreviewLoading: boolean;
  onFileAdded: (file: SongFile) => void;
}

/** Shows the chart the selected key will open, or an uploader when that key has none. */
function FileSection({
  selectedSong,
  selectedKey,
  previewFileUrl,
  isPreviewLoading,
  onFileAdded,
}: FileSectionProps): JSX.Element {
  const [showUploader, setShowUploader] = useState(false);

  useEffect(() => {
    setShowUploader(false);
  }, [selectedSong?.id, selectedKey]);

  if (!selectedKey) {
    return (
      <p className="text-label text-fg-muted">
        Pick a key. A dot marks the keys that have a chart.
      </p>
    );
  }

  const filesForSelectedKey = getFilesForKey(selectedSong, selectedKey);
  const firstFile = filesForSelectedKey[0];

  if (isPreviewLoading) {
    return (
      <div className="flex items-center gap-2 text-label text-fg-muted">
        <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-fg-muted border-t-transparent" />
        Loading chart
      </div>
    );
  }

  if (!firstFile) {
    return (
      <div className="flex flex-col gap-2">
        <p className="text-label text-coral">No chart for {selectedKey} yet.</p>
        <SongFileUploader
          songId={selectedSong.id}
          songKey={selectedKey}
          onUploadComplete={onFileAdded}
        />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <Label>Chart for {selectedKey}</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setShowUploader((isShown) => !isShown)}
        >
          {showUploader ? "Cancel" : "Add another"}
        </Button>
      </div>

      {previewFileUrl && isImage(firstFile.name) ? (
        <div className="flex justify-center rounded-md border border-hairline bg-surface-sunken p-2">
          <img
            src={previewFileUrl}
            alt={firstFile.name}
            className="max-h-60 rounded-sm object-contain"
          />
        </div>
      ) : (
        <div className="flex items-center gap-2 rounded-md border border-hairline px-3 py-2.5 text-body text-fg">
          <FileIcon className="h-4 w-4 shrink-0 text-fg-dim" strokeWidth={1.75} />
          <span className="truncate">{firstFile.name}</span>
        </div>
      )}

      {showUploader ? (
        <SongFileUploader
          songId={selectedSong.id}
          songKey={selectedKey}
          onUploadComplete={(newFile: SongFile) => {
            onFileAdded(newFile);
            setShowUploader(false);
          }}
        />
      ) : null}
    </div>
  );
}

export { FileSection };
