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
import { SongVideoField } from "@/components/setlists/song-video-field";
import { FileSection } from "@/components/setlists/FileSection";
import { useReadCharts } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { useSongs } from "@/hooks/use-songs";
import { pickCharts } from "@/lib/chords/chart-key";
import {
  describeKeyAuthor,
  describeSongKey,
  describeTeamChange,
} from "@/lib/chords/chart-notice";
import {
  normalizeSectionOrder,
  SetlistSong,
  SectionOrder,
} from "@/types";
import type { LastVideo } from "@/lib/song-video";
import {
  Loader2Icon,
  StickyNoteIcon,
} from "lucide-react";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";
import { SectionOrderEditor } from "@/components/songs/section-order-editor";

const NO_SONG = {};

interface EditSongDialogProps {
  editingSong: SetlistSong | null;
  /** Shows only what someone came for: the key, or what keeps the song from being played. */
  part?: "key" | "chart";
  /** Says when the song was last played in another key. */
  lastPlayed?: string;
  /** The video each song had in an earlier setlist, by song id. */
  lastVideos?: ReadonlyMap<string, LastVideo>;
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

  if (JSON.stringify(edited.video) !== JSON.stringify(opened.video)) {
    changes.video = edited.video ?? null;
  }

  return changes;
}

export function EditSongDialog({
  editingSong,
  part,
  lastPlayed = "",
  lastVideos,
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
  // Set by whoever would rather change the team's key than the chart, which is asked the same way as any other change of it.
  const [isKeyPicked, setIsKeyPicked] = useState(false);
  const isKeyOnly = part === "key" || (part === "chart" && isKeyPicked);
  const isChartOnly = part === "chart" && !isKeyPicked;

  useEffect(() => {
    setIsKeyPicked(false);

    if (editingSong) {
      // A message from the last save would lie over the Save button.
      toast.dismiss();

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

  const chartSong = songInDb ?? editingSong?.song ?? NO_SONG;
  const { pick, notice } = useSongNotice(chartSong, editableSong?.key ?? "");
  const hasChanges = Boolean(
    openedSong && editableSong && Object.keys(getChanges(openedSong, editableSong)).length > 0,
  );
  const hasNewKey = Boolean(editableSong?.key) && editableSong?.key !== openedSong?.key;
  // Until the chart is dealt with, the only buttons are the ones that do that.
  const isChartOpen = isChartOnly && (pick.files.length === 0 || Boolean(notice?.isStuck));

  /** Says what the picked key does to the team's, or what the chart does in the one it has. */
  const describePickedKey = () => {
    if (openedSong?.key && editableSong?.key && hasNewKey) {
      return describeTeamChange(openedSong.key, editableSong.key);
    }

    if (!isKeyOnly) {
      return describeSongKey(chartSong, editableSong?.key ?? "");
    }

    if (editableSong?.key && hasNewKey) {
      return `The team's key will be ${editableSong.key}.`;
    }

    const author = describeKeyAuthor(openedSong?.key ?? "", editingSong?.keyAuthor);

    // Who added the song says less about its key than what it was the last time.
    return editingSong?.keyAuthor?.previousKey ? author : lastPlayed || author;
  };

  /** Names the key on the button that saves it, so the last tap holds no surprise. */
  const getSaveLabel = () => {
    if (isKeyOnly) {
      return hasNewKey
        ? `${openedSong?.key ? "Change" : "Set"} to ${editableSong?.key}`
        : `${openedSong?.key ? "Change" : "Set"} key`;
    }

    if (hasNewKey) {
      return `Save in ${editableSong?.key}`;
    }

    // A chart is saved the moment it is added, so then there is nothing left to save.
    return isChartOnly ? "Done" : "Save changes";
  };

  return (
    <Dialog open={!!editingSong} onOpenChange={(open) => onOpenChange(open)}>
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto"
        // A tap beside the dialog is easy to make by accident, and would drop what was changed.
        onInteractOutside={(eventArgs) => hasChanges && eventArgs.preventDefault()}
        // One way out is enough where there are buttons at the bottom.
        closeProps={isChartOpen ? undefined : { className: "hidden" }}
      >
        <DialogHeader>
          <DialogTitle className="truncate">
            {isKeyOnly
              ? `${openedSong?.key ? "Change" : "Set"} key for everyone`
              : editingSong?.song.title || "Edit song"}
          </DialogTitle>
          <DialogDescription>
            {isKeyOnly
              ? `${editingSong?.song.title}, in this setlist.`
              : "Changes here are for everyone."}
          </DialogDescription>
        </DialogHeader>

        {editingSong && editableSong && (
          <div className="flex min-w-0 flex-col gap-5">
            {isChartOnly ? null : (
              <div className="flex flex-col gap-2">
                {isKeyOnly ? null : <Label>Team's key</Label>}
                <KeyPicker
                  selectedKey={editableSong.key ?? ""}
                  onSelect={handleKeyChange}
                  uploadedKeys={listUploadedKeys(songInDb?.keyedFiles)}
                  currentKey={openedSong?.key || undefined}
                  detail={
                    notice?.wait && !isKeyOnly ? notice.text : describePickedKey()
                  }
                  isWaiting={Boolean(notice?.wait) && !isKeyOnly}
                />
              </div>
            )}

            {part ? null : (
              <SongVideoField
                key={editingSong.id}
                video={editableSong.video}
                onChange={(video) => setEditableSong((prev) => ({ ...prev, video }))}
                songTitle={editingSong.song.title}
                lastVideo={lastVideos?.get(editingSong.songId)}
              />
            )}

            {isKeyOnly ? null : (
              <FileSection
                selectedSong={songInDb ?? editingSong.song}
                selectedKey={editableSong.key ?? ""}
                onPickKey={(key) => {
                  handleKeyChange(key);
                  setIsKeyPicked(isChartOnly);
                }}
              />
            )}

            {part ? null : (
              <>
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

                {/* Notes */}
                <div className="flex flex-col gap-2">
                  <Label className="inline-flex items-center gap-2">
                    <StickyNoteIcon className="h-3 w-3" strokeWidth={1.75} />
                    Notes
                  </Label>
                  <Textarea
                    maxLength={MAX_NOTES_LENGTH}
                    value={editableSong.notes || ""}
                    onChange={(eventArgs) => handleNotesChange(eventArgs.target.value)}
                    placeholder="Skip verse 2, watch the tempo change"
                    className="min-h-[80px] resize-none"
                  />
                  <p className="text-label text-fg-muted">
                    Only for this setlist. They show with the chart.
                  </p>
                </div>
              </>
            )}

            {isChartOpen ? null : (
              <div className="sticky -bottom-5 -mx-5 -mb-5 flex items-center justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
                {isChartOnly ? null : (
                  <DialogClose asChild>
                    <Button type="button" variant="ghost" disabled={isSaving}>
                      Cancel
                    </Button>
                  </DialogClose>
                )}
                <Button
                  variant={isChartOnly ? "outline" : "default"}
                  onClick={handleSave}
                  disabled={isSaving || (isKeyOnly && !hasNewKey)}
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
                    getSaveLabel()
                  )}
                </Button>
              </div>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
