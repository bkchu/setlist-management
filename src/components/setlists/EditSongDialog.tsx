import { MAX_NOTES_LENGTH } from "@/lib/limits";
import { useEffect, useState } from "react";
import { toast } from "sonner";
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
import { useSongNotice } from "@/hooks/use-song-notice";
import { useSongs } from "@/hooks/use-songs";
import { listDoubtfulKeys, needsKeyAnswer, pickCharts } from "@/lib/chords/chart-key";
import { describeSongKey, describeTeamChange } from "@/lib/chords/chart-notice";
import {
  normalizeSectionOrder,
  SetlistSong,
  SectionOrder,
} from "@/types";
import {
  Loader2Icon,
  StickyNoteIcon,
} from "lucide-react";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";

const NO_SONG = {};

interface EditSongDialogProps {
  editingSong: SetlistSong | null;
  /** A key to start with in place of the saved one, for someone who came to give the team the key they are looking at. */
  suggestedKey?: string;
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
  suggestedKey,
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
      // A message from the last save would lie over the Save button.
      toast.dismiss();

      const opened = {
        ...editingSong,
        sectionOrder: normalizeSectionOrder(editingSong.sectionOrder),
      };

      setOpenedSong(opened);
      setEditableSong({ ...opened, key: suggestedKey || opened.key });
    } else {
      setOpenedSong(null);
      setEditableSong(null);
    }
  }, [editingSong, suggestedKey]);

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

  const chartSong = songInDb ?? editingSong?.song ?? NO_SONG;
  const { notice, pick } = useSongNotice(chartSong, editableSong?.key ?? "");
  const hasChanges = Boolean(
    openedSong && editableSong && Object.keys(getChanges(openedSong, editableSong)).length > 0,
  );
  const hasNewKey = Boolean(editableSong?.key) && editableSong?.key !== openedSong?.key;

  /** Says what the picked key does to the team's, or how far the team's is from the chart. */
  const describePickedKey = () =>
    openedSong?.key && editableSong?.key && hasNewKey
      ? describeTeamChange(openedSong.key, editableSong.key)
      : describeSongKey(chartSong, editableSong?.key ?? "");

  return (
    <Dialog open={!!editingSong} onOpenChange={(open) => onOpenChange(open)}>
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto"
        // A tap beside the dialog is easy to make by accident, and would drop what was changed.
        onInteractOutside={(eventArgs) => hasChanges && eventArgs.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle className="truncate">
            {editingSong?.song.title || "Edit song"}
          </DialogTitle>
          <DialogDescription>
            Changes here are for the whole team.
          </DialogDescription>
        </DialogHeader>

        {editingSong && editableSong && (
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex flex-col gap-2">
              <Label>Key</Label>
              <KeyPicker
                selectedKey={editableSong.key ?? ""}
                onSelect={handleKeyChange}
                uploadedKeys={listUploadedKeys(songInDb?.keyedFiles)}
                teamKey={openedSong?.key || undefined}
                isForTeam
                doubtfulKeys={pick.files.flatMap(listDoubtfulKeys)}
                detail={
                  notice?.wait ? notice.text : describePickedKey()
                }
                isWaiting={Boolean(notice?.wait)}
              />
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
                  Use default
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

            <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
              <DialogClose asChild>
                <Button type="button" variant="ghost" disabled={isSaving}>
                  Cancel
                </Button>
              </DialogClose>
              {/* The likely answer to an open question is the one gold button then. */}
              <Button
                variant={pick.files.some(needsKeyAnswer) ? "outline" : "default"}
                onClick={handleSave}
                disabled={isSaving}
              >
                {isSaving ? (
                  <>
                    <Loader2Icon
                      className="h-3 w-3 animate-spin"
                      strokeWidth={1.75}
                    />
                    Saving
                  </>
                ) : (
                  hasNewKey ? `Save in ${editableSong.key}` : "Save changes"
                )}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
