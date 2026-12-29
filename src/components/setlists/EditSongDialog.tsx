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
import type { SetlistSongChanges } from "@/api/setlists/put";
import { SongNotesField } from "@/components/setlists/song-notes-field";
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
import { describeSaveError } from "@/lib/server-fn-error";
import type { LastNotes } from "@/lib/song-notes";
import { normalizeSectionOrder, SetlistSong } from "@/types";
import { useSaveProblem } from "@/hooks/use-save-problem";
import { useVideoDraft } from "@/hooks/use-video-draft";
import type { LastVideo } from "@/lib/song-video";
import { Loader2Icon } from "lucide-react";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";

const NO_SONG = {};

interface EditSongDialogProps {
  /** The setlist's song as it was when the dialog opened. */
  editingSong: SetlistSong | null;
  /** The setlist's own video as it is now, which someone else may change while the dialog is open. */
  ownVideo?: SetlistSong["ownVideo"];
  /** Shows only what someone came for: the key, what keeps the song from being played, or the notes. */
  part?: "key" | "chart" | "notes";
  /** Says when the song was last played in another key. */
  lastPlayed?: string;
  /** The video each song had in an earlier setlist, by song id. */
  lastVideos?: ReadonlyMap<string, LastVideo>;
  /** What was noted for each song in an earlier setlist, by song id. */
  lastNotes?: ReadonlyMap<string, LastNotes>;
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
  ownVideo,
  part,
  lastPlayed = "",
  lastVideos,
  lastNotes,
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
  const songInDb = editingSong
    ? songs.find((s) => s.id === editingSong.songId)
    : null;
  const video = useVideoDraft({
    songVideo: (songInDb ?? editingSong?.song)?.video,
    ownVideo,
  });
  const { videoChange, reset: resetVideo } = video;
  const { problem, setProblem } = useSaveProblem(Boolean(video.clash));
  // Set by whoever would rather change the team's key than the chart, which is asked the same way as any other change of it.
  const [isKeyPicked, setIsKeyPicked] = useState(false);
  const isKeyOnly = part === "key" || (part === "chart" && isKeyPicked);
  const isChartOnly = part === "chart" && !isKeyPicked;
  const isNotesOnly = part === "notes";

  useEffect(() => {
    setIsKeyPicked(false);
    setProblem("");

    if (editingSong) {
      // A message from the last save would lie over the Save button.
      toast.dismiss();

      const opened = {
        ...editingSong,
        // The song's own order counts until the setlist has one, so that is the one to change.
        sectionOrder: normalizeSectionOrder(
          editingSong.sectionOrder ?? editingSong.song.defaultSectionOrder
        ),
      };

      setOpenedSong(opened);
      setEditableSong(opened);
      resetVideo();
    } else {
      setOpenedSong(null);
      setEditableSong(null);
    }
  }, [editingSong, resetVideo, setProblem]);

  const changes: SetlistSongChanges =
    openedSong && editableSong
      ? { ...getChanges(openedSong, editableSong), ...(videoChange ? { videoChange } : {}) }
      : {};
  const hasChanges = Object.keys(changes).length > 0;

  const handleSave = async () => {
    if (openedSong && editableSong?.id) {
      if (!hasChanges) {
        onOpenChange(false);
        return;
      }

      setIsSaving(true);
      setProblem("");
      try {
        await onSave(editableSong.id, changes);
        onOpenChange(false);
      } catch (error) {
        setProblem(describeSaveError(error, "Couldn't save the song. Try again."));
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

  const chartSong = songInDb ?? editingSong?.song ?? NO_SONG;
  const { pick, notice } = useSongNotice(chartSong, editableSong?.key ?? "");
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

    if (isNotesOnly) {
      return "Save for everyone";
    }

    if (hasNewKey) {
      return `Save in ${editableSong?.key}`;
    }

    // A chart is saved the moment it is added, so then there is nothing left to save.
    return isChartOnly ? "Done" : "Save changes";
  };

  return (
    <Dialog open={!!editingSong} onOpenChange={(open) => !isSaving && onOpenChange(open)}>
      <DialogContent
        className="w-[calc(100vw-2rem)] max-w-md max-h-[90vh] overflow-y-auto outline-hidden!"
        // A tap beside the dialog is easy to make by accident, and would drop what was changed.
        onInteractOutside={(eventArgs) => hasChanges && eventArgs.preventDefault()}
        // The first thing in it is a key, and a ring around C reads as if the key was changed.
        onOpenAutoFocus={(eventArgs) => {
          if (!part) {
            eventArgs.preventDefault();
            (eventArgs.currentTarget as HTMLElement).focus();
          }
        }}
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
              : isNotesOnly
                ? "How you play it in this setlist."
                : "The whole team sees these changes."}
          </DialogDescription>
        </DialogHeader>

        {editingSong && editableSong && (
          <div className="flex min-w-0 flex-col gap-5">
            {isChartOnly || isNotesOnly ? null : (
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
                state={video}
                songTitle={editingSong.song.title}
                lastVideo={lastVideos?.get(editingSong.songId)}
              />
            )}

            {isKeyOnly || isNotesOnly ? null : (
              <FileSection
                selectedSong={songInDb ?? editingSong.song}
                selectedKey={editableSong.key ?? ""}
                onPickKey={(key) => {
                  handleKeyChange(key);
                  setIsKeyPicked(isChartOnly);
                }}
              />
            )}

            {part && !isNotesOnly ? null : (
              <SongNotesField
                value={{
                  notes: editableSong.notes ?? "",
                  sectionOrder: editableSong.sectionOrder ?? [],
                }}
                onChange={(songNotes) => setEditableSong((prev) => ({ ...prev, ...songNotes }))}
                defaultOrder={(songInDb ?? editingSong.song).defaultSectionOrder}
                lastNotes={lastNotes?.get(editingSong.songId)}
              />
            )}

            {isChartOpen ? null : (
              <div className="sticky -bottom-5 -mx-5 -mb-5 flex flex-wrap items-center justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
                {problem ? (
                  <p role="alert" className="mb-1.5 w-full text-body text-coral">
                    {problem}
                  </p>
                ) : null}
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
                  disabled={isSaving || Boolean(video.clash) || (isKeyOnly && !hasNewKey)}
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
