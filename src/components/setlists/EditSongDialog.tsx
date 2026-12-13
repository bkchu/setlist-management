import { useCallback, useEffect, useState } from "react";
import { Document, Page, pdfjs } from "react-pdf";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogHeader,
  DialogDescription,
  DialogClose,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { SongFileUploader } from "@/components/songs/song-file-uploader";
import { useSongs } from "@/hooks/use-songs";
import { signSongFilePath } from "@/lib/storage";
import { cn, isImage, isPDF } from "@/lib/utils";
import {
  getFilesForKey,
  hasFilesForSpecificKey,
  normalizeSectionOrder,
  SetlistSong,
  SectionOrder,
  SongFile,
} from "@/types";
import {
  ChevronDownIcon,
  ExternalLinkIcon,
  Loader2Icon,
  StickyNoteIcon,
} from "lucide-react";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";
import "react-pdf/dist/Page/AnnotationLayer.css";
import "react-pdf/dist/Page/TextLayer.css";

pdfjs.GlobalWorkerOptions.workerSrc = `//unpkg.com/pdfjs-dist@${pdfjs.version}/build/pdf.worker.min.js`;

const KEY_OPTIONS = [
  "G",
  "Gb",
  "F#",
  "F",
  "E",
  "Eb",
  "D",
  "Db",
  "C#",
  "C",
  "B",
  "Bb",
  "A",
  "Ab",
];

interface EditSongDialogProps {
  editingSong: SetlistSong | null;
  onOpenChange: (isOpen: boolean) => void;
  onSave: (songId: string, updates: Partial<SetlistSong>) => void;
}

export function EditSongDialog({
  editingSong,
  onOpenChange,
  onSave,
}: EditSongDialogProps) {
  const { songs } = useSongs();
  const [editableSong, setEditableSong] = useState<Partial<SetlistSong> | null>(
    null
  );
  const [editPreviewFileUrl, setEditPreviewFileUrl] = useState<string | null>(
    null
  );
  const [isEditPreviewLoading, setIsEditPreviewLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isPreviewExpanded, setIsPreviewExpanded] = useState(false);

  useEffect(() => {
    if (editingSong) {
      setEditableSong({
        ...editingSong,
        sectionOrder: normalizeSectionOrder(editingSong.sectionOrder),
      });
      setIsPreviewExpanded(false);
    } else {
      setEditableSong(null);
    }
  }, [editingSong]);

  // Only re-fetch preview when songId or key changes, not when notes change
  const songId = editableSong?.songId;
  const selectedKey = editableSong?.key;

  useEffect(() => {
    if (!songId) {
      setEditPreviewFileUrl(null);
      return;
    }
    const songInDb = songs.find((s) => s.id === songId);
    if (!songInDb) return;
    if (!selectedKey) {
      setEditPreviewFileUrl(null);
      return;
    }
    const files = getFilesForKey(songInDb, selectedKey);
    if (files.length > 0) {
      const file = files[0];
      setIsEditPreviewLoading(true);
      signSongFilePath(file.path, 3600)
        .then((url) => setEditPreviewFileUrl(url))
        .catch((err) => {
          console.error("Error creating signed URL for edit", err);
          setEditPreviewFileUrl(null);
        })
        .finally(() => setIsEditPreviewLoading(false));
    } else {
      setEditPreviewFileUrl(null);
    }
  }, [songId, selectedKey, songs]);

  const handleSave = async () => {
    if (editableSong && editableSong.id) {
      setIsSaving(true);
      try {
        await Promise.resolve(
          onSave(editableSong.id, {
            key: editableSong.key,
            notes: editableSong.notes,
            sectionOrder: editableSong.sectionOrder,
          })
        );
        onOpenChange(false);
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleKeyChange = (key: string) => {
    if (editableSong) {
      setEditableSong((prev) => ({ ...prev, key }));
      setIsPreviewExpanded(false);
    }
  };

  const handleNotesChange = (notes: string) => {
    if (editableSong) {
      setEditableSong((prev) => ({ ...prev, notes }));
    }
  };

  const handleSectionOrderChange = (sectionOrder: SectionOrder) => {
    if (editableSong) {
      setEditableSong((prev) => ({ ...prev, sectionOrder }));
    }
  };

  const handleResetSectionOrder = () => {
    if (songInDb && editableSong) {
      setEditableSong((prev) => ({
        ...prev,
        sectionOrder: songInDb.defaultSectionOrder || [],
      }));
    }
  };

  const handleOpenFile = useCallback(() => {
    if (editPreviewFileUrl) {
      window.open(editPreviewFileUrl, "_blank");
    }
  }, [editPreviewFileUrl]);

  const songInDb = editingSong
    ? songs.find((s) => s.id === editingSong.songId)
    : null;

  const filesForSelectedKey =
    songInDb && selectedKey ? getFilesForKey(songInDb, selectedKey) : [];
  const currentFile: SongFile | null =
    filesForSelectedKey.length > 0 ? filesForSelectedKey[0] : null;

  return (
    <Dialog open={!!editingSong} onOpenChange={(open) => onOpenChange(open)}>
      <DialogContent className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="truncate">
            {editingSong?.song.title || "Edit song"}
          </DialogTitle>
          <DialogDescription className="truncate">
            {editingSong?.song.artist || "Update key and notes for this setlist."}
          </DialogDescription>
        </DialogHeader>

        {editingSong && editableSong && (
          <div className="flex flex-col gap-5">
            {/* Key selection: hairline mono chips */}
            <div className="flex flex-col gap-2">
              <Label>Key</Label>
              <div className="flex flex-wrap gap-1">
                {KEY_OPTIONS.map((key) => {
                  const hasFiles = songInDb
                    ? hasFilesForSpecificKey(songInDb, key)
                    : false;
                  const isSelected = editableSong.key === key;

                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => handleKeyChange(key)}
                      className={cn(
                        "inline-flex items-center gap-1 rounded-sm border px-2 py-1",
                        "font-mono text-label transition-colors duration-fast ease-out-quart",
                        "focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-honey focus-visible:ring-offset-2 focus-visible:ring-offset-surface-overlay",
                        isSelected
                          ? "border-honey text-honey bg-honey-soft"
                          : hasFiles
                          ? "border-hairline-strong text-fg hover:bg-surface-elevated"
                          : "border-hairline text-fg-dim hover:text-fg-muted hover:bg-surface-elevated"
                      )}
                    >
                      <span>{key}</span>
                      {hasFiles && !isSelected ? (
                        <span className="h-1 w-1 rounded-full bg-honey" />
                      ) : null}
                    </button>
                  );
                })}
              </div>
              <p className="text-label text-fg-dim">
                Keys with files are marked with a dot.
              </p>
            </div>

            {/* File preview */}
            {selectedKey ? (
              <div className="flex flex-col gap-2">
                <Label>File for {selectedKey}</Label>

                {isEditPreviewLoading ? (
                  <div className="flex items-center gap-2 border border-hairline rounded-md px-3 py-2 text-body text-fg-muted">
                    <Loader2Icon
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.75}
                    />
                    Loading
                  </div>
                ) : currentFile && editPreviewFileUrl ? (
                  <div className="border border-hairline rounded-md overflow-hidden">
                    <div
                      className="group flex items-center justify-between gap-2 px-3 py-2.5 cursor-pointer hover:bg-surface-elevated transition-colors duration-fast ease-out-quart"
                      onClick={() => setIsPreviewExpanded(!isPreviewExpanded)}
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <ChevronDownIcon
                          className={cn(
                            "h-3.5 w-3.5 text-fg-dim transition-transform shrink-0",
                            isPreviewExpanded && "rotate-180"
                          )}
                          strokeWidth={1.75}
                        />
                        <span className="truncate text-body text-fg">
                          {currentFile.name}
                        </span>
                      </div>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        onClick={(eventArgs) => {
                          eventArgs.stopPropagation();
                          handleOpenFile();
                        }}
                        aria-label="Open file in new tab"
                      >
                        <ExternalLinkIcon
                          className="h-3 w-3"
                          strokeWidth={1.75}
                        />
                      </Button>
                    </div>

                    {isPreviewExpanded ? (
                      <div className="border-t border-hairline bg-surface-sunken p-3">
                        {isImage(currentFile.name) ? (
                          <img
                            src={editPreviewFileUrl}
                            alt={currentFile.name}
                            className="mx-auto max-h-48 rounded-md object-contain"
                            loading="lazy"
                          />
                        ) : isPDF(currentFile.name) ? (
                          <div className="flex justify-center">
                            <Document
                              file={editPreviewFileUrl}
                              loading={
                                <div className="flex items-center justify-center py-8">
                                  <Loader2Icon
                                    className="h-3.5 w-3.5 animate-spin text-fg-dim"
                                    strokeWidth={1.75}
                                  />
                                </div>
                              }
                            >
                              <Page
                                pageNumber={1}
                                width={240}
                                renderTextLayer={false}
                                renderAnnotationLayer={false}
                              />
                            </Document>
                          </div>
                        ) : (
                          <p className="text-center text-label text-fg-muted py-4">
                            Preview not available.{" "}
                            <button
                              type="button"
                              onClick={handleOpenFile}
                              className="text-honey hover:underline"
                            >
                              Open file
                            </button>
                          </p>
                        )}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="flex flex-col gap-2">
                    <p className="text-label text-fg-muted">
                      No file for {selectedKey} yet.
                    </p>
                    <SongFileUploader
                      songId={editingSong.songId}
                      songKey={selectedKey}
                      onUploadComplete={() => {
                        // refresh handled via React Query
                      }}
                    />
                  </div>
                )}
              </div>
            ) : null}

            {/* Section order */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <Label>Section order</Label>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  disabled={
                    !songInDb?.defaultSectionOrder ||
                    songInDb.defaultSectionOrder.length === 0
                  }
                  onClick={handleResetSectionOrder}
                >
                  Reset to default
                </Button>
              </div>
              <SectionOrderEditor
                value={editableSong.sectionOrder || []}
                onChange={handleSectionOrderChange}
                hideHeader
              />
            </div>

            {/* Performance notes */}
            <div className="flex flex-col gap-2">
              <Label className="inline-flex items-center gap-2">
                <StickyNoteIcon className="h-3 w-3" strokeWidth={1.75} />
                Performance notes
              </Label>
              <Textarea
                value={editableSong.notes || ""}
                onChange={(eventArgs) => handleNotesChange(eventArgs.target.value)}
                placeholder="e.g., Skip verse 2, watch for tempo change"
                className="min-h-[80px] resize-none"
              />
              <p className="text-label text-fg-muted">
                Notes for this setlist only. Visible during live viewing.
              </p>
            </div>

            <div className="flex items-center justify-end gap-1.5 pt-2">
              <DialogClose asChild>
                <Button type="button" variant="ghost" disabled={isSaving}>
                  Cancel
                </Button>
              </DialogClose>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving ? (
                  <>
                    <Loader2Icon
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.75}
                    />
                    Saving
                  </>
                ) : (
                  "Save changes"
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
