import { MAX_NOTES_LENGTH } from "@/lib/limits";
import { useEffect, useState } from "react";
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
import type { SetlistSongChanges } from "@/api/setlists/put";
import { FileSection } from "@/components/setlists/FileSection";
import { useReadCharts } from "@/hooks/use-read-charts";
import { useSongs } from "@/hooks/use-songs";
import { pickCharts } from "@/lib/chords/chart-key";
import {
  normalizeSectionOrder,
  SetlistSong,
  SectionOrder,
} from "@/types";
import {
  Loader2Icon,
  StickyNoteIcon,
} from "lucide-react";
import { KeyChips, countChartsByKey } from "@/components/songs/key-chips";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";

interface EditSongDialogProps {
  editingSong: SetlistSong | null;
  onOpenChange: (isOpen: boolean) => void;
  /** Gets only the fields that were edited; the dialog stays open when it rejects. */
  onSave: (setlistSongId: string, changes: SetlistSongChanges) => Promise<void>;
}

/** Keeps only the fields that differ from what the dialog opened with, so an old copy cannot undo the others. */
function getChanges(
  opened: Partial<SetlistSong>,
  edited: Partial<SetlistSong>
): SetlistSongChanges {
  const changes: SetlistSongChanges = {};

  if (edited.key !== opened.key) {
    changes.key = edited.key;
  }

  if (edited.notes !== opened.notes) {
    changes.notes = edited.notes;
  }

  if (JSON.stringify(edited.sectionOrder) !== JSON.stringify(opened.sectionOrder)) {
    changes.sectionOrder = edited.sectionOrder;
  }

  return changes;
}

export function EditSongDialog({
  editingSong,
  onOpenChange,
  onSave,
}: EditSongDialogProps) {
  const { songs } = useSongs();
  const readCharts = useReadCharts();
  const [editableSong, setEditableSong] = useState<Partial<SetlistSong> | null>(
    null
  );
  const [openedSong, setOpenedSong] = useState<Partial<SetlistSong> | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (editingSong) {
      const opened = {
        ...editingSong,
        sectionOrder: normalizeSectionOrder(editingSong.sectionOrder),
      };

      setOpenedSong(opened);
      setEditableSong(opened);
    } else {
      setOpenedSong(null);
      setEditableSong(null);
    }
  }, [editingSong]);

  const handleSave = async () => {
    if (openedSong && editableSong?.id) {
      const changes = getChanges(openedSong, editableSong);

      if (Object.keys(changes).length === 0) {
        onOpenChange(false);
        return;
      }

      setIsSaving(true);
      try {
        await onSave(editableSong.id, changes);
        onOpenChange(false);
      } catch {
        // The page has said why; staying open keeps what was typed.
      } finally {
        setIsSaving(false);
      }
    }
  };

  const handleKeyChange = (key: string) => {
    if (editableSong) {
      setEditableSong((prev) => ({ ...prev, key }));
      readCharts(pickCharts(songInDb ?? editableSong.song ?? {}, key).unread ?? []);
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
        sectionOrder: normalizeSectionOrder(songInDb.defaultSectionOrder),
      }));
    }
  };

  const songInDb = editingSong
    ? songs.find((s) => s.id === editingSong.songId)
    : null;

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
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label>Key</Label>
              <KeyChips
                selectedKey={editableSong.key ?? ""}
                onSelect={handleKeyChange}
                chartCounts={countChartsByKey(songInDb?.keyedFiles)}
              />
              <p className="text-label text-fg-dim">
                The team sees the new key once you save. A dot marks the keys a chart was
                uploaded in.
              </p>
            </div>

            <FileSection
              selectedSong={songInDb ?? editingSong.song}
              selectedKey={editableSong.key ?? ""}
            />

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
                maxLength={MAX_NOTES_LENGTH}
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
