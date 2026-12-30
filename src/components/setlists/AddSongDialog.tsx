import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
  DialogHeader,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { SongPicker } from "@/components/songs/song-picker";
import { useReadCharts } from "@/hooks/use-read-charts";
import { useSongNotice } from "@/hooks/use-song-notice";
import { useSongs } from "@/hooks/use-songs";
import { useSaveProblem } from "@/hooks/use-save-problem";
import { useVideoDraft } from "@/hooks/use-video-draft";
import { toast } from "sonner";
import { groupChartsByKey, pickCharts } from "@/lib/chords/chart-key";
import { describeSongKey } from "@/lib/chords/chart-notice";
import { cn } from "@/lib/utils";
import { listPlayedKeys } from "@/lib/played-keys";
import { describeSaveError } from "@/lib/server-fn-error";
import type { LastNotes } from "@/lib/song-notes";
import type { LastVideo } from "@/lib/song-video";
import {
  Song,
  normalizeSectionOrder,
  Setlist,
  SetlistSong,
  SetlistVideoChange,
} from "@/types";
import { ChevronLeftIcon, Loader2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { ComponentProps } from "react";
import { PlayedKeyChips } from "@/components/setlists/played-key-chips";
import { SongNotesField } from "@/components/setlists/song-notes-field";
import { SongVideoField } from "@/components/setlists/song-video-field";
import { FileSection } from "@/components/setlists/FileSection";
import { SongForm } from "@/components/songs/song-form";
import { useAuth } from "@/hooks/use-auth";
import { useCreateSong } from "@/api/songs/post";
import type { SectionOrder } from "@/types/song";
import { KeyPicker, listUploadedKeys } from "@/components/songs/key-picker";

/** The key a newly picked song starts in: the one it was last played in, else its only key with a chart, else none. */
function initialKeyFor(song: Song): string {
  const [lastPlayed] = listPlayedKeys(song);
  const groups = groupChartsByKey(song);

  if (lastPlayed) {
    return lastPlayed.key;
  }

  return groups.length === 1 ? groups[0].key : "";
}

/** `find` a song in the library, then `add` it in a key, or `create` one that is not there yet. */
type Step = "find" | "create" | "add";

const NO_SONG = {};

interface AddSongDialogProps {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  setlist: Setlist;
  /** Tells the person that the song was added, or rejects when it was not. */
  onSongAdded: (newSong: SetlistSong, videoChange?: SetlistVideoChange) => Promise<void>;
  /** The video each song had in an earlier setlist, by song id. */
  lastVideos?: ReadonlyMap<string, LastVideo>;
  /** What was noted for each song in an earlier setlist, by song id. */
  lastNotes?: ReadonlyMap<string, LastNotes>;
}

export function AddSongDialog({
  isOpen,
  onOpenChange,
  setlist,
  onSongAdded,
  lastVideos,
  lastNotes,
}: AddSongDialogProps) {
  const { songs, hasLoaded, error: songsError } = useSongs();
  const { user } = useAuth();
  const createSong = useCreateSong();
  const [isAddingSong, setIsAddingSong] = useState(false);
  const [addSongForm, setAddSongForm] = useState({
    songId: "",
    key: "",
    notes: "",
    sectionOrder: [] as SectionOrder,
  });
  const [selectedSongInModal, setSelectedSongInModal] = useState<Song | null>(
    null
  );
  const [step, setStep] = useState<Step>("find");
  const [query, setQuery] = useState("");
  const [wasOpen, setWasOpen] = useState(isOpen);
  const takenSongIds = useMemo(
    () => new Set(setlist.songs.map(({ songId }) => songId)),
    [setlist.songs]
  );
  // The list has the newest copy, with a chart that was just added or read.
  const selectedSong =
    songs.find((song) => song.id === selectedSongInModal?.id) ?? selectedSongInModal;
  const video = useVideoDraft({ songVideo: selectedSong?.video });
  const { problem, setProblem } = useSaveProblem(Boolean(video.clash));
  /** The link given while creating a song, whose form knows only the song's own fields. */
  const newSongVideo = useVideoDraft({});

  const readCharts = useReadCharts();
  const { notice } = useSongNotice(selectedSong ?? NO_SONG, addSongForm.key);

  const handleKeyChange = (key: string) => {
    setAddSongForm((prev) => ({ ...prev, key }));

    if (selectedSong) {
      readCharts(pickCharts(selectedSong, key).unread ?? []);
    }
  };

  const resetVideo = video.reset;

  const handlePick = useCallback(
    (song: Song) => {
      // A message from the last song added would lie over the Add button.
      toast.dismiss();
      setProblem("");
      setSelectedSongInModal(song);
      setAddSongForm({
        songId: song.id,
        key: initialKeyFor(song),
        notes: "",
        sectionOrder: normalizeSectionOrder(song.defaultSectionOrder),
      });
      resetVideo();
      setStep("add");
    },
    [resetVideo, setProblem]
  );

  const handleBackToSearch = () => {
    setAddSongForm({ songId: "", key: "", notes: "", sectionOrder: [] });
    video.reset();
    newSongVideo.reset();
    setProblem("");
    setSelectedSongInModal(null);
    setStep("find");
  };

  // Starting over on the way out would show the search again while the dialog fades.
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);

    if (isOpen) {
      handleBackToSearch();
      setQuery("");
    }
  }

  const handleAddNewSong = async () => {
    if (isAddingSong) return;

    if (!setlist) {
      toast.error("Open a setlist first, then add the song.");
      return;
    }

    // Not looked up in the library, which may not hold a song yet that was created a moment ago.
    const song = selectedSong;

    if (!song) {
      toast.error("Pick a song first.");
      return;
    }

    const songAlreadyInSetlist = setlist.songs.some(
      (s) => s.songId === addSongForm.songId
    );
    if (songAlreadyInSetlist) {
      toast.error(`${song.title} is already in this setlist.`);
      return;
    }

    setIsAddingSong(true);
    setProblem("");
    try {
      const tempId = crypto.randomUUID();
      const newSong: SetlistSong = {
        id: tempId,
        songId: addSongForm.songId,
        order: setlist.songs.length + 1,
        key: addSongForm.key,
        notes: addSongForm.notes,
        sectionOrder: addSongForm.sectionOrder,
        title: song.title,
        artist: song.artist,
        song,
      };

      try {
        await onSongAdded(newSong, video.videoChange);
      } catch (error) {
        setProblem(describeSaveError(error, "Couldn't add the song. Try again."));
        return;
      }

      onOpenChange(false);
    } catch (error) {
      // The page has said why.
      console.error("Error adding song to setlist:", error);
    } finally {
      setIsAddingSong(false);
    }
  };

  const handleCreateSong: ComponentProps<typeof SongForm>["onSubmit"] = async (songData, meta) => {
    setIsAddingSong(true);

    try {
      const created = await createSong.mutateAsync({
        title: songData.title!,
        artist: songData.artist,
        notes: songData.notes,
        files: songData.files,
        keyedFiles: songData.keyedFiles,
        organizationId: user!.organizationId!,
      });

      const key = meta?.selectedKey ?? "";
      const newSetlistSong: SetlistSong = {
        id: crypto.randomUUID(),
        songId: created.id,
        order: setlist.songs.length + 1,
        key,
        notes: "",
        title: created.title,
        artist: created.artist,
        song: {
          id: created.id,
          title: created.title,
          artist: created.artist,
          files: created.files,
          keyedFiles: created.keyedFiles,
        },
      };

      try {
        await onSongAdded(newSetlistSong, newSongVideo.videoChange);
      } catch (error) {
        setProblem(describeSaveError(error, "Couldn't add the song. Try again."));
        // The song itself was created, so a second try must add that one rather than create it again.
        setSelectedSongInModal(created);
        setAddSongForm({
          songId: created.id,
          key,
          notes: "",
          sectionOrder: [],
        });
        video.reset(newSongVideo.draft);
        setStep("add");
        return;
      }

      onOpenChange(false);
    } catch (error) {
      console.error(error);
      toast.error("Couldn't add the song. Try again.");
    } finally {
      setIsAddingSong(false);
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!isAddingSong) {
          onOpenChange(open);
        }
      }}
    >
      <DialogContent
        className={cn(
          // Held at the top, so a keyboard on the screen covers the end of the list and not the search.
          "top-4 flex max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md translate-y-0 flex-col sm:top-[8dvh] sm:max-h-[84dvh]",
          step !== "find" && "overflow-y-auto"
        )}
        // One way out is enough where there are buttons at the bottom.
        closeProps={{ className: step === "find" ? undefined : "hidden" }}
        // A tap beside the dialog is easy to make by accident, and would drop the picked song or what was typed.
        onInteractOutside={(eventArgs) => step !== "find" && eventArgs.preventDefault()}
        onEscapeKeyDown={(eventArgs) => {
          if (step === "find" && query) {
            eventArgs.preventDefault();
            setQuery("");
          }
        }}
      >
        <DialogHeader className="shrink-0 flex-row items-center gap-1">
          {step === "find" ? null : (
            <Button
              variant="ghost"
              size="icon"
              className="-my-1.5 -ml-2 shrink-0"
              aria-label="Back to search"
              disabled={isAddingSong}
              onClick={handleBackToSearch}
            >
              <ChevronLeftIcon className="h-4 w-4" strokeWidth={1.75} />
            </Button>
          )}
          <div className="min-w-0">
            <DialogTitle className={cn(step === "add" && "line-clamp-2")}>
              {step === "find" ? "Add song to setlist" : null}
              {step === "create" ? "New song" : null}
              {step === "add" ? selectedSong?.title : null}
            </DialogTitle>
            {step === "add" && selectedSong?.artist.trim() ? (
              <DialogDescription>{selectedSong.artist}</DialogDescription>
            ) : null}
          </div>
        </DialogHeader>

        {step === "find" ? (
          <SongPicker
            songs={songs}
            hasLoaded={hasLoaded}
            hasFailed={Boolean(songsError)}
            takenSongIds={takenSongIds}
            query={query}
            onQueryChange={setQuery}
            onPick={handlePick}
            onCreate={() => setStep("create")}
          />
        ) : null}

        {step === "create" && !user?.organizationId ? (
          <p className="text-body text-fg-muted">
            Join or create a team first, then add songs.
          </p>
        ) : null}

        {step === "create" && user?.organizationId ? (
          <SongForm
            variant="inline"
            initialTitle={query.trim()}
            // While the dialog fades, the library already holds the song that was just created.
            library={
              isOpen
                ? { songs, takenSongIds, hint: "Pick it to use it instead.", onPick: handlePick }
                : undefined
            }
            onOpenChange={onOpenChange}
            onSubmit={handleCreateSong}
          >
            <SongVideoField state={newSongVideo} songTitle="this song" />
          </SongForm>
        ) : null}

        {step === "add" && selectedSong ? (
          <div className="flex min-w-0 flex-col gap-5">
            <div className="flex min-w-0 flex-col gap-3">
              <Label>Team's key</Label>
              <PlayedKeyChips
                song={selectedSong}
                selectedKey={addSongForm.key}
                onSelectKey={handleKeyChange}
              />
              <KeyPicker
                selectedKey={addSongForm.key}
                onSelect={handleKeyChange}
                uploadedKeys={listUploadedKeys(selectedSong.keyedFiles)}
                detail={
                  notice?.wait
                    ? notice.text
                    : describeSongKey(selectedSong, addSongForm.key)
                }
                isWaiting={Boolean(notice?.wait)}
              />
              <SongVideoField
                key={selectedSong.id}
                state={video}
                songTitle={selectedSong.title}
                lastVideo={lastVideos?.get(selectedSong.id)}
              />
              <FileSection
                selectedSong={selectedSong}
                selectedKey={addSongForm.key}
                onPickKey={handleKeyChange}
              />
            </div>
            <SongNotesField
              value={{ notes: addSongForm.notes, sectionOrder: addSongForm.sectionOrder }}
              onChange={(songNotes) => setAddSongForm((prev) => ({ ...prev, ...songNotes }))}
              defaultOrder={selectedSong.defaultSectionOrder}
              lastNotes={lastNotes?.get(selectedSong.id)}
            />
          </div>
        ) : null}

        {step === "add" ? (
          <DialogFooter className="sticky -bottom-5 -mx-5 -mb-5 flex-row flex-wrap justify-end gap-1.5 border-t border-hairline bg-surface-overlay px-5 py-3">
            {problem ? (
              <p role="alert" className="mb-1.5 w-full text-body text-coral">
                {problem}
              </p>
            ) : null}
            <Button
              variant="ghost"
              disabled={isAddingSong}
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              onClick={handleAddNewSong}
              disabled={
                isAddingSong || Boolean(video.clash) || !selectedSongInModal || !addSongForm.key
              }
            >
              {isAddingSong ? (
                <>
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Adding
                </>
              ) : (
                addSongForm.key ? `Add in ${addSongForm.key}` : "Add song"
              )}
            </Button>
          </DialogFooter>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
